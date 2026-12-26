import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { STRATMAP_SCHEMA_URL } from './aiSpec';
import {
  ARROW_STYLES,
  createEmptyDocument,
  createId,
  ECHELONS,
  FRONTLINE_STYLES,
  isAffiliation,
  sanitizeHexColor,
  slugifyFilename,
  UNIT_TYPES,
} from './defaults';
import type {
  ArrowEntity,
  ArrowStyle,
  BasemapId,
  BattleEntity,
  BattlePhase,
  CameraState,
  EchelonId,
  Faction,
  FrontlineEntity,
  FrontlineStyle,
  LngLat,
  MapConfig,
  StratMapDocument,
  SymbolSystem,
  TextEntity,
  UnitEntity,
  UnitTypeId,
  ZoneEntity,
  ZoneFillStyle,
} from './types';

interface StratMapDB extends DBSchema {
  autosave: {
    key: string;
    value: StratMapDocument;
  };
}

export interface ImportDocumentResult {
  doc: StratMapDocument;
  loadedCount: number;
  skippedCount: number;
  warnings: string[];
  /** True when camera was omitted/invalid in input so the map should auto-fit to entities */
  shouldFitCamera: boolean;
}

interface FactionLookup {
  byId: Set<string>;
  byNameLower: Map<string, string>;
  fallbackId: string;
}

interface ParseDiagnostics {
  loadedCount: number;
  skippedCount: number;
  warnings: string[];
}

const DB_NAME = 'stratmap-db';
const DB_VERSION = 1;
const STORE_NAME = 'autosave';
const CURRENT_KEY = 'current';
const MAX_WARNINGS = 12;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_UNIT_TYPES = new Set<string>(UNIT_TYPES.map((u) => u.id));
const VALID_ECHELONS = new Set<string>(ECHELONS.map((e) => e.id));
const VALID_ARROW_STYLES = new Set<string>(ARROW_STYLES.map((s) => s.id));
const VALID_FRONTLINE_STYLES = new Set<string>(FRONTLINE_STYLES.map((s) => s.id));
const VALID_BASEMAPS = new Set<BasemapId>(['strategic', 'topo', 'osm', 'satellite']);

let dbPromise: Promise<IDBPDatabase<StratMapDB>> | null = null;

function getDb(): Promise<IDBPDatabase<StratMapDB>> {
  dbPromise ??= openDB<StratMapDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    },
  }).catch((err) => {
    // Allow future retries instead of permanently caching a rejected promise
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export async function loadCachedDocument(): Promise<StratMapDocument | null> {
  try {
    const db = await getDb();
    const raw = await db.get(STORE_NAME, CURRENT_KEY);
    if (!raw) return null;
    return parseAndValidateDocument(raw);
  } catch (err) {
    console.warn('[StratMap] Could not load cached map from IndexedDB:', err);
    return null;
  }
}

export async function saveCachedDocument(doc: StratMapDocument): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, doc, CURRENT_KEY);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function pushWarning(diag: ParseDiagnostics, message: string): void {
  if (diag.warnings.length < MAX_WARNINGS) {
    diag.warnings.push(message);
  }
}

function looksLikeSwappedLatLng(raw: unknown): boolean {
  if (!Array.isArray(raw) || raw.length < 2) return false;
  const [first, second] = raw as unknown[];
  if (typeof first !== 'number' || typeof second !== 'number') return false;
  if (!Number.isFinite(first) || !Number.isFinite(second)) return false;
  return Math.abs(second) > 85 && Math.abs(first) <= 85;
}

function sanitizeLngLat(raw: unknown, diag?: ParseDiagnostics): LngLat | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const [lng, lat] = raw as unknown[];
  if (typeof lng !== 'number' || typeof lat !== 'number') return null;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

  if (diag && looksLikeSwappedLatLng(raw)) {
    pushWarning(
      diag,
      `Coordinate [${lng}, ${lat}] has |latitude| > 85° (coordinates must be [longitude, latitude]).`
    );
  }
  return [Math.max(-180, Math.min(180, lng)), Math.max(-85, Math.min(85, lat))];
}

function sanitizePointList(
  raw: unknown,
  minLength: number,
  diag?: ParseDiagnostics
): LngLat[] | null {
  if (!Array.isArray(raw)) return null;
  const pts: LngLat[] = [];
  for (const item of raw) {
    const pt = sanitizeLngLat(item, diag);
    if (pt) pts.push(pt);
  }
  return pts.length >= minLength ? pts : null;
}

function allocateUniqueId(preferred: string, used: Set<string>, prefix: string): string {
  const clean = preferred.trim();
  if (clean && !FORBIDDEN_KEYS.has(clean) && !used.has(clean)) {
    used.add(clean);
    return clean;
  }
  let candidate = createId(prefix);
  while (used.has(candidate)) {
    candidate = createId(prefix);
  }
  used.add(candidate);
  return candidate;
}

function sanitizeFactions(raw: unknown, fallback: Faction[]): Faction[] {
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  const out: Faction[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    const derivedId = rawId || slugifyFilename(name, 'faction');
    if (FORBIDDEN_KEYS.has(derivedId) || seen.has(derivedId)) continue;
    seen.add(derivedId);
    out.push({
      id: derivedId,
      name: name.slice(0, 80),
      color: sanitizeHexColor(item.color),
      affiliation: isAffiliation(item.affiliation) ? item.affiliation : 'neutral',
    });
  }

  return out.length > 0 ? out : fallback;
}

function buildFactionLookup(factions: Faction[]): FactionLookup {
  const byId = new Set<string>();
  const byNameLower = new Map<string, string>();
  for (const f of factions) {
    byId.add(f.id);
    byNameLower.set(f.name.toLowerCase(), f.id);
  }
  return { byId, byNameLower, fallbackId: factions[0].id };
}

function resolveFactionId(raw: Record<string, unknown>, lookup: FactionLookup): string {
  let rawRef = '';
  if (typeof raw.factionId === 'string') {
    rawRef = raw.factionId.trim();
  } else if (typeof raw.faction === 'string') {
    rawRef = raw.faction.trim();
  }

  if (rawRef && lookup.byId.has(rawRef)) return rawRef;
  if (rawRef) {
    const byName = lookup.byNameLower.get(rawRef.toLowerCase());
    if (byName) return byName;
  }
  return lookup.fallbackId;
}

function sanitizeBaseFields(
  raw: Record<string, unknown>,
  preferredKey: string,
  kindPrefix: string,
  usedIds: Set<string>,
  lookup: FactionLookup
) {
  const rawId = typeof raw.id === 'string' ? raw.id.trim() : preferredKey;
  const id = allocateUniqueId(rawId, usedIds, kindPrefix);
  const factionId = resolveFactionId(raw, lookup);
  const label = typeof raw.label === 'string' ? raw.label.slice(0, 120) : '';
  const visible = typeof raw.visible === 'boolean' ? raw.visible : true;
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : Date.now();
  return { id, factionId, label, visible, createdAt };
}

function describeEntityForWarning(raw: Record<string, unknown>, fallbackName: string): string {
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  return label ? `"${label.slice(0, 40)}"` : fallbackName;
}

function sanitizeUnitEntity(
  raw: Record<string, unknown>,
  base: ReturnType<typeof sanitizeBaseFields>,
  diag: ParseDiagnostics
): UnitEntity | null {
  const position = sanitizeLngLat(raw.position, diag);
  if (!position) {
    pushWarning(
      diag,
      `Skipped unit ${describeEntityForWarning(raw, base.id)}: invalid [lng, lat] position.`
    );
    return null;
  }
  const symbolSystem: SymbolSystem = raw.symbolSystem === 'generic' ? 'generic' : 'nato';
  const unitType: UnitTypeId =
    typeof raw.unitType === 'string' && VALID_UNIT_TYPES.has(raw.unitType)
      ? (raw.unitType as UnitTypeId)
      : 'infantry';
  const echelon: EchelonId =
    typeof raw.echelon === 'string' && VALID_ECHELONS.has(raw.echelon)
      ? (raw.echelon as EchelonId)
      : 'division';

  return {
    ...base,
    kind: 'unit',
    position,
    symbolSystem,
    unitType,
    echelon,
    scale: clampFinite(raw.scale, 0.4, 2.5, 1),
    rotation: clampFinite(raw.rotation, -180, 180, 0),
  };
}

function sanitizeArrowEntity(
  raw: Record<string, unknown>,
  base: ReturnType<typeof sanitizeBaseFields>,
  diag: ParseDiagnostics
): ArrowEntity | null {
  const points = sanitizePointList(raw.points, 2, diag);
  if (!points) {
    pushWarning(
      diag,
      `Skipped arrow ${describeEntityForWarning(raw, base.id)}: needs at least 2 valid [lng, lat] points.`
    );
    return null;
  }
  const style: ArrowStyle =
    typeof raw.style === 'string' && VALID_ARROW_STYLES.has(raw.style)
      ? (raw.style as ArrowStyle)
      : 'assault';
  return {
    ...base,
    kind: 'arrow',
    points,
    style,
    width: clampFinite(raw.width, 0.4, 2.5, 1),
    curved: typeof raw.curved === 'boolean' ? raw.curved : true,
  };
}

function sanitizeFrontlineEntity(
  raw: Record<string, unknown>,
  base: ReturnType<typeof sanitizeBaseFields>,
  diag: ParseDiagnostics
): FrontlineEntity | null {
  const points = sanitizePointList(raw.points, 2, diag);
  if (!points) {
    pushWarning(
      diag,
      `Skipped frontline ${describeEntityForWarning(raw, base.id)}: needs at least 2 valid [lng, lat] points.`
    );
    return null;
  }
  const style: FrontlineStyle =
    typeof raw.style === 'string' && VALID_FRONTLINE_STYLES.has(raw.style)
      ? (raw.style as FrontlineStyle)
      : 'standard';
  return {
    ...base,
    kind: 'frontline',
    points,
    style,
    flipSide: typeof raw.flipSide === 'boolean' ? raw.flipSide : false,
    curved: typeof raw.curved === 'boolean' ? raw.curved : true,
    width: clampFinite(raw.width, 0.5, 2.2, 1),
  };
}

function sanitizeZoneEntity(
  raw: Record<string, unknown>,
  base: ReturnType<typeof sanitizeBaseFields>,
  diag: ParseDiagnostics
): ZoneEntity | null {
  const points = sanitizePointList(raw.points, 3, diag);
  if (!points) {
    pushWarning(
      diag,
      `Skipped zone ${describeEntityForWarning(raw, base.id)}: needs at least 3 valid [lng, lat] points.`
    );
    return null;
  }
  const fillStyle: ZoneFillStyle = raw.fillStyle === 'hatched' ? 'hatched' : 'solid';
  return {
    ...base,
    kind: 'zone',
    points,
    fillStyle,
    opacity: clampFinite(raw.opacity, 0.05, 0.9, 0.28),
    borderWidth: clampFinite(raw.borderWidth, 0, 8, 2),
  };
}

function sanitizeTextEntity(
  raw: Record<string, unknown>,
  base: ReturnType<typeof sanitizeBaseFields>,
  diag: ParseDiagnostics
): TextEntity | null {
  const position = sanitizeLngLat(raw.position, diag);
  if (!position) {
    pushWarning(
      diag,
      `Skipped text ${describeEntityForWarning(raw, base.id)}: invalid [lng, lat] position.`
    );
    return null;
  }
  return {
    ...base,
    kind: 'text',
    position,
    fontSize: clampFinite(raw.fontSize, 10, 48, 15),
    bold: typeof raw.bold === 'boolean' ? raw.bold : true,
    halo: typeof raw.halo === 'boolean' ? raw.halo : true,
  };
}

function sanitizeEntity(
  preferredKey: string,
  raw: unknown,
  usedIds: Set<string>,
  lookup: FactionLookup,
  diag: ParseDiagnostics
): BattleEntity | null {
  if (!isPlainObject(raw) || FORBIDDEN_KEYS.has(preferredKey)) {
    diag.skippedCount += 1;
    return null;
  }

  const kind = typeof raw.kind === 'string' ? raw.kind : '';
  const base = sanitizeBaseFields(raw, preferredKey, kind || 'entity', usedIds, lookup);

  let entity: BattleEntity | null = null;
  switch (kind) {
    case 'unit':
      entity = sanitizeUnitEntity(raw, base, diag);
      break;
    case 'arrow':
      entity = sanitizeArrowEntity(raw, base, diag);
      break;
    case 'frontline':
      entity = sanitizeFrontlineEntity(raw, base, diag);
      break;
    case 'zone':
      entity = sanitizeZoneEntity(raw, base, diag);
      break;
    case 'text':
      entity = sanitizeTextEntity(raw, base, diag);
      break;
    default:
      pushWarning(diag, `Skipped unknown entity kind "${kind || 'missing'}".`);
      break;
  }

  if (entity) {
    diag.loadedCount += 1;
  } else {
    diag.skippedCount += 1;
  }
  return entity;
}

/**
 * Accepts canonical entity records (`Record<id, Entity>`) AND AI-friendly arrays (`Entity[]`).
 */
function sanitizeEntitiesCollection(
  raw: unknown,
  lookup: FactionLookup,
  diag: ParseDiagnostics
): Record<string, BattleEntity> {
  const clean: Record<string, BattleEntity> = {};
  const usedIds = new Set<string>();

  if (Array.isArray(raw)) {
    for (const item of raw) {
      const entity = sanitizeEntity('', item, usedIds, lookup, diag);
      if (entity) clean[entity.id] = entity;
    }
    return clean;
  }

  if (!isPlainObject(raw)) return clean;

  for (const [key, value] of Object.entries(raw)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const entity = sanitizeEntity(key, value, usedIds, lookup, diag);
    if (entity) clean[entity.id] = entity;
  }
  return clean;
}

function resolveSourcePhases(rawPhases: unknown, rawTopLevelEntities: unknown): unknown[] | null {
  if (Array.isArray(rawPhases) && rawPhases.length > 0) {
    return rawPhases as unknown[];
  }
  if (rawTopLevelEntities === undefined) {
    return null;
  }
  return [{ id: 'phase-1', name: 'Phase 1', order: 0, entities: rawTopLevelEntities }];
}

function sanitizeSinglePhase(
  item: unknown,
  idx: number,
  lookup: FactionLookup,
  diag: ParseDiagnostics
): BattlePhase | null {
  if (!isPlainObject(item)) return null;
  const id =
    typeof item.id === 'string' && item.id.trim() && !FORBIDDEN_KEYS.has(item.id)
      ? item.id.trim()
      : `phase-${idx + 1}`;
  const name =
    typeof item.name === 'string' && item.name.trim()
      ? item.name.trim().slice(0, 80)
      : `Phase ${idx + 1}`;
  const order =
    typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : idx;

  return {
    id,
    name,
    order,
    entities: sanitizeEntitiesCollection(item.entities, lookup, diag),
  };
}

function sanitizePhases(
  rawPhases: unknown,
  rawTopLevelEntities: unknown,
  factions: Faction[],
  fallback: BattlePhase[],
  diag: ParseDiagnostics
): BattlePhase[] {
  const sourcePhases = resolveSourcePhases(rawPhases, rawTopLevelEntities);
  if (!sourcePhases) return fallback;

  const lookup = buildFactionLookup(factions);
  const phases: BattlePhase[] = [];

  for (let idx = 0; idx < sourcePhases.length; idx++) {
    const phase = sanitizeSinglePhase(sourcePhases[idx], idx, lookup, diag);
    if (phase) phases.push(phase);
  }

  return phases.length > 0 ? phases : fallback;
}

function sanitizeCamera(
  raw: unknown,
  fallback: CameraState
): { camera: CameraState; hasExplicitCenter: boolean } {
  if (!isPlainObject(raw)) {
    return { camera: fallback, hasExplicitCenter: false };
  }
  const explicitCenter = sanitizeLngLat(raw.center);
  return {
    hasExplicitCenter: explicitCenter !== null,
    camera: {
      center: explicitCenter ?? fallback.center,
      zoom: clampFinite(raw.zoom, 0, 22, fallback.zoom),
      bearing: clampFinite(raw.bearing, -180, 180, 0),
      pitch: clampFinite(raw.pitch, 0, 85, 0),
    },
  };
}

function sanitizeMapConfig(raw: unknown, fallback: MapConfig): MapConfig {
  if (!isPlainObject(raw)) return fallback;
  const basemapId: BasemapId =
    typeof raw.basemapId === 'string' && VALID_BASEMAPS.has(raw.basemapId as BasemapId)
      ? (raw.basemapId as BasemapId)
      : fallback.basemapId;
  return {
    basemapId,
    eraId: typeof raw.eraId === 'string' && raw.eraId.trim() ? raw.eraId.trim() : 'modern',
    showModernRoads:
      typeof raw.showModernRoads === 'boolean' ? raw.showModernRoads : fallback.showModernRoads,
    showModernLabels:
      typeof raw.showModernLabels === 'boolean' ? raw.showModernLabels : fallback.showModernLabels,
  };
}

/**
 * Computes `[southwest, northeast]` bounding box across all entities in a phase.
 */
export function computePhaseBounds(
  entities: Record<string, BattleEntity>
): [LngLat, LngLat] | null {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  const include = ([lng, lat]: LngLat) => {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  };

  for (const ent of Object.values(entities)) {
    if (ent.kind === 'unit' || ent.kind === 'text') {
      include(ent.position);
    } else {
      for (const pt of ent.points) include(pt);
    }
  }

  if (!Number.isFinite(minLng)) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function parseDocumentWithReport(raw: unknown): ImportDocumentResult {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid StratMap file: expected a JSON object.');
  }

  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 1) {
    throw new Error(`Unsupported StratMap schema version: ${JSON.stringify(raw.schemaVersion)}`);
  }

  const fallback = createEmptyDocument();
  const diag: ParseDiagnostics = { loadedCount: 0, skippedCount: 0, warnings: [] };
  const factions = sanitizeFactions(raw.factions, fallback.factions);
  const phases = sanitizePhases(raw.phases, raw.entities, factions, fallback.phases, diag);
  const activePhaseId =
    typeof raw.activePhaseId === 'string' && phases.some((p) => p.id === raw.activePhaseId)
      ? raw.activePhaseId
      : phases[0].id;

  const { camera, hasExplicitCenter } = sanitizeCamera(raw.camera, fallback.camera);
  const activePhase = phases.find((p) => p.id === activePhaseId) ?? phases[0];
  const bounds = computePhaseBounds(activePhase.entities);
  const shouldFitCamera = !hasExplicitCenter && bounds !== null;

  const finalCamera: CameraState =
    shouldFitCamera && bounds
      ? {
          ...camera,
          center: [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2],
        }
      : camera;

  const doc: StratMapDocument = {
    schemaVersion: 1,
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : fallback.id,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 120)
        : fallback.title,
    updatedAt:
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : Date.now(),
    camera: finalCamera,
    mapConfig: sanitizeMapConfig(raw.mapConfig, fallback.mapConfig),
    factions,
    activePhaseId,
    phases,
  };

  return {
    doc,
    loadedCount: diag.loadedCount,
    skippedCount: diag.skippedCount,
    warnings: diag.warnings,
    shouldFitCamera,
  };
}

export function parseAndValidateDocument(raw: unknown): StratMapDocument {
  return parseDocumentWithReport(raw).doc;
}

/**
 * Extracts a JSON object from raw text, markdown fenced code blocks (```json ... ```),
 * or LLM responses with surrounding prose.
 */
export function extractJsonFromText(input: string): string {
  const trimmed = input.trim();
  if (trimmed.startsWith('{')) return trimmed;

  // Scan fenced ``` blocks using indexOf (no backtracking regexes)
  let searchFrom = 0;
  while (searchFrom < trimmed.length) {
    const openIdx = trimmed.indexOf('```', searchFrom);
    if (openIdx === -1) break;
    const afterTicks = trimmed.indexOf('\n', openIdx + 3);
    if (afterTicks === -1) break;
    const closeIdx = trimmed.indexOf('```', afterTicks + 1);
    if (closeIdx === -1) break;
    const body = trimmed.slice(afterTicks + 1, closeIdx).trim();
    if (body.startsWith('{')) return body;
    searchFrom = closeIdx + 3;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

export function parseImportText(rawText: string): ImportDocumentResult {
  const candidate = extractJsonFromText(rawText);
  if (!candidate) {
    throw new Error('Paste a StratMap JSON object before importing.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch (err) {
    throw new Error(
      'Could not parse JSON. Check for trailing commas or incomplete brackets and try again.',
      { cause: err }
    );
  }

  return parseDocumentWithReport(parsed);
}

export function formatImportSummary(result: ImportDocumentResult): string {
  const unitWord = result.loadedCount === 1 ? 'element' : 'elements';
  const base = `Loaded "${result.doc.title}" (${result.loadedCount} ${unitWord})`;
  if (result.skippedCount > 0) {
    const firstWarning = result.warnings[0] ? ` — ${result.warnings[0]}` : '';
    return `${base}; skipped ${result.skippedCount} invalid${firstWarning}`;
  }
  if (result.warnings.length > 0) {
    return `${base} — ${result.warnings[0]}`;
  }
  return base;
}

export function serializeDocument(doc: StratMapDocument): string {
  return JSON.stringify(
    {
      $schema: STRATMAP_SCHEMA_URL,
      ...doc,
    },
    null,
    2
  );
}

export function triggerFileDownload(href: string, filename: string, revokeAfterMs?: number): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  if (revokeAfterMs !== undefined) {
    setTimeout(() => URL.revokeObjectURL(href), revokeAfterMs);
  }
}

export function downloadDocumentFile(doc: StratMapDocument): void {
  const slug = slugifyFilename(doc.title);
  const blob = new Blob([serializeDocument(doc)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  triggerFileDownload(url, `${slug}.stratmap.json`, 1000);
}

export async function readDocumentFileWithReport(file: File): Promise<ImportDocumentResult> {
  const text = await file.text();
  return parseImportText(text);
}

export async function readDocumentFile(file: File): Promise<StratMapDocument> {
  const result = await readDocumentFileWithReport(file);
  return result.doc;
}
