import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  ARROW_STYLES,
  createEmptyDocument,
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

const DB_NAME = 'stratmap-db';
const DB_VERSION = 1;
const STORE_NAME = 'autosave';
const CURRENT_KEY = 'current';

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

function sanitizeLngLat(raw: unknown): LngLat | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const [lng, lat] = raw as unknown[];
  if (typeof lng !== 'number' || typeof lat !== 'number') return null;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [Math.max(-180, Math.min(180, lng)), Math.max(-85, Math.min(85, lat))];
}

function sanitizePointList(raw: unknown, minLength: number): LngLat[] | null {
  if (!Array.isArray(raw)) return null;
  const pts: LngLat[] = [];
  for (const item of raw) {
    const pt = sanitizeLngLat(item);
    if (pt) pts.push(pt);
  }
  return pts.length >= minLength ? pts : null;
}

function sanitizeFactions(raw: unknown, fallback: Faction[]): Faction[] {
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  const out: Faction[] = [];

  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!id || !name || FORBIDDEN_KEYS.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: name.slice(0, 80),
      color: sanitizeHexColor(item.color),
      affiliation: isAffiliation(item.affiliation) ? item.affiliation : 'neutral',
    });
  }

  return out.length > 0 ? out : fallback;
}

function sanitizeBaseFields(
  raw: Record<string, unknown>,
  key: string,
  validFactionIds: Set<string>,
  fallbackFactionId: string
) {
  const id = typeof raw.id === 'string' && raw.id.trim() && !FORBIDDEN_KEYS.has(raw.id)
    ? raw.id.trim()
    : key;
  const factionId =
    typeof raw.factionId === 'string' && validFactionIds.has(raw.factionId)
      ? raw.factionId
      : fallbackFactionId;
  const label = typeof raw.label === 'string' ? raw.label.slice(0, 120) : '';
  const visible = typeof raw.visible === 'boolean' ? raw.visible : true;
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : Date.now();
  return { id, factionId, label, visible, createdAt };
}

function sanitizeUnitEntity(
  raw: Record<string, unknown>,
  base: ReturnType<typeof sanitizeBaseFields>
): UnitEntity | null {
  const position = sanitizeLngLat(raw.position);
  if (!position) return null;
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
  base: ReturnType<typeof sanitizeBaseFields>
): ArrowEntity | null {
  const points = sanitizePointList(raw.points, 2);
  if (!points) return null;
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
  base: ReturnType<typeof sanitizeBaseFields>
): FrontlineEntity | null {
  const points = sanitizePointList(raw.points, 2);
  if (!points) return null;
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
  base: ReturnType<typeof sanitizeBaseFields>
): ZoneEntity | null {
  const points = sanitizePointList(raw.points, 3);
  if (!points) return null;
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
  base: ReturnType<typeof sanitizeBaseFields>
): TextEntity | null {
  const position = sanitizeLngLat(raw.position);
  if (!position) return null;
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
  key: string,
  raw: unknown,
  validFactionIds: Set<string>,
  fallbackFactionId: string
): BattleEntity | null {
  if (!isPlainObject(raw) || FORBIDDEN_KEYS.has(key)) return null;
  const base = sanitizeBaseFields(raw, key, validFactionIds, fallbackFactionId);

  switch (raw.kind) {
    case 'unit':
      return sanitizeUnitEntity(raw, base);
    case 'arrow':
      return sanitizeArrowEntity(raw, base);
    case 'frontline':
      return sanitizeFrontlineEntity(raw, base);
    case 'zone':
      return sanitizeZoneEntity(raw, base);
    case 'text':
      return sanitizeTextEntity(raw, base);
    default:
      return null;
  }
}

function sanitizeEntitiesRecord(
  raw: unknown,
  validFactionIds: Set<string>,
  fallbackFactionId: string
): Record<string, BattleEntity> {
  const clean: Record<string, BattleEntity> = {};
  if (!isPlainObject(raw)) return clean;

  for (const [key, value] of Object.entries(raw)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const entity = sanitizeEntity(key, value, validFactionIds, fallbackFactionId);
    if (entity) {
      clean[entity.id] = entity;
    }
  }
  return clean;
}

function sanitizePhases(
  raw: unknown,
  factions: Faction[],
  fallback: BattlePhase[]
): BattlePhase[] {
  if (!Array.isArray(raw)) return fallback;
  const validFactionIds = new Set(factions.map((f) => f.id));
  const fallbackFactionId = factions[0].id;
  const phases: BattlePhase[] = [];

  for (let idx = 0; idx < raw.length; idx++) {
    const item: unknown = raw[idx];
    if (!isPlainObject(item)) continue;
    const id =
      typeof item.id === 'string' && item.id.trim() && !FORBIDDEN_KEYS.has(item.id)
        ? item.id.trim()
        : `phase-${idx + 1}`;
    const name = typeof item.name === 'string' && item.name.trim()
      ? item.name.trim().slice(0, 80)
      : `Phase ${idx + 1}`;
    const order =
      typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : idx;

    phases.push({
      id,
      name,
      order,
      entities: sanitizeEntitiesRecord(item.entities, validFactionIds, fallbackFactionId),
    });
  }

  return phases.length > 0 ? phases : fallback;
}

function sanitizeCamera(raw: unknown, fallback: CameraState): CameraState {
  if (!isPlainObject(raw)) return fallback;
  const center = sanitizeLngLat(raw.center) ?? fallback.center;
  return {
    center,
    zoom: clampFinite(raw.zoom, 0, 22, fallback.zoom),
    bearing: clampFinite(raw.bearing, -180, 180, 0),
    pitch: clampFinite(raw.pitch, 0, 85, 0),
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

export function parseAndValidateDocument(raw: unknown): StratMapDocument {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid StratMap file: expected a JSON object.');
  }

  if (raw.schemaVersion !== 1) {
    throw new Error(`Unsupported StratMap schema version: ${String(raw.schemaVersion)}`);
  }

  const fallback = createEmptyDocument();
  const factions = sanitizeFactions(raw.factions, fallback.factions);
  const phases = sanitizePhases(raw.phases, factions, fallback.phases);
  const activePhaseId =
    typeof raw.activePhaseId === 'string' && phases.some((p) => p.id === raw.activePhaseId)
      ? raw.activePhaseId
      : phases[0].id;

  return {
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
    camera: sanitizeCamera(raw.camera, fallback.camera),
    mapConfig: sanitizeMapConfig(raw.mapConfig, fallback.mapConfig),
    factions,
    activePhaseId,
    phases,
  };
}

export function serializeDocument(doc: StratMapDocument): string {
  return JSON.stringify(doc, null, 2);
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

export async function readDocumentFile(file: File): Promise<StratMapDocument> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error('Could not parse JSON. Make sure you selected a valid .stratmap.json file.', {
      cause: err,
    });
  }
  return parseAndValidateDocument(parsed);
}
