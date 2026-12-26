import type {
  Feature,
  FeatureCollection as GeoJsonFeatureCollection,
  Geometry,
  Polygon,
} from 'geojson';
import { buildArrowGeometry, buildFrontlineGeometry, getPolygonCentroid } from './geometry';
import { getActivePhase } from './store';
import type { UnitSymbolSpec } from './symbols';
import type {
  ArrowEntity,
  Faction,
  FrontlineEntity,
  LngLat,
  StratMapDocument,
  TextEntity,
  ToolId,
  ToolPresets,
  UnitEntity,
  ZoneEntity,
} from './types';

export type FeatureCollection = GeoJsonFeatureCollection<Geometry>;

export interface EntityFeatureBundle {
  zonesSolid: FeatureCollection;
  zonesHatched: FeatureCollection;
  zonesOutline: FeatureCollection;
  frontlineRibbons: FeatureCollection;
  frontlines: FeatureCollection;
  frontlineTicks: FeatureCollection;
  arrowShafts: FeatureCollection;
  arrowPolys: FeatureCollection;
  units: FeatureCollection;
  labels: FeatureCollection;
  handles: FeatureCollection;
  usedImageKeys: Set<string>;
}

export interface DraftFeatureBundle {
  draftPolys: FeatureCollection;
  draftLines: FeatureCollection;
  draftPts: FeatureCollection;
}

export interface ImageResolvers {
  resolveUnitIcon: (spec: UnitSymbolSpec) => { key: string; ready: boolean };
  resolveHatchPattern: (color: string) => string;
}

function fc(features: Feature[]): FeatureCollection {
  return { type: 'FeatureCollection', features };
}

function pushSelectionHandles(
  handles: Feature[],
  entityId: string,
  points: LngLat[]
): void {
  for (const [idx, pt] of points.entries()) {
    handles.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: pt },
      properties: { entityId, vertexIndex: idx },
    });
  }
}

function pushShapeLabel(
  labels: Feature[],
  entityId: string,
  label: string,
  coordinates: LngLat,
  color: string,
  fontSize: number,
  selected: boolean
): void {
  if (!label.trim()) return;
  labels.push({
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: {
      entityId,
      label,
      color,
      fontSize,
      bold: true,
      halo: true,
      selected,
    },
  });
}

interface Accumulator {
  zonesSolid: Feature[];
  zonesHatched: Feature[];
  zonesOutline: Feature[];
  frontlineRibbons: Feature[];
  frontlines: Feature[];
  frontlineTicks: Feature[];
  arrowShafts: Feature[];
  arrowPolys: Feature[];
  units: Feature[];
  labels: Feature[];
  handles: Feature[];
  usedImageKeys: Set<string>;
}

function appendZone(
  acc: Accumulator,
  entity: ZoneEntity,
  color: string,
  selected: boolean,
  resolvers: ImageResolvers
): void {
  if (entity.points.length < 3) return;
  const ring = [...entity.points, entity.points[0]];
  const polyGeom: Polygon = { type: 'Polygon', coordinates: [ring] };

  if (entity.fillStyle === 'hatched') {
    const patternKey = resolvers.resolveHatchPattern(color);
    acc.usedImageKeys.add(patternKey);
    acc.zonesHatched.push({
      type: 'Feature',
      geometry: polyGeom,
      properties: {
        entityId: entity.id,
        patternKey,
        opacity: Math.min(1, entity.opacity * 1.4),
      },
    });
  } else {
    acc.zonesSolid.push({
      type: 'Feature',
      geometry: polyGeom,
      properties: { entityId: entity.id, color, opacity: entity.opacity },
    });
  }

  acc.zonesOutline.push({
    type: 'Feature',
    geometry: polyGeom,
    properties: { entityId: entity.id, color, borderWidth: entity.borderWidth, selected },
  });

  pushShapeLabel(
    acc.labels,
    entity.id,
    entity.label,
    getPolygonCentroid(entity.points),
    color,
    13,
    selected
  );
  if (selected) pushSelectionHandles(acc.handles, entity.id, entity.points);
}

function appendFrontline(
  acc: Accumulator,
  entity: FrontlineEntity,
  color: string,
  selected: boolean
): void {
  const geom = buildFrontlineGeometry(
    entity.points,
    entity.style,
    entity.flipSide,
    entity.curved,
    entity.width
  );
  if (!geom) return;

  acc.frontlines.push({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: geom.line },
    properties: {
      entityId: entity.id,
      color,
      style: entity.style,
      width: entity.width,
      selected,
    },
  });

  if (geom.shadeRibbon) {
    acc.frontlineRibbons.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: geom.shadeRibbon },
      properties: { entityId: entity.id, color },
    });
  }

  for (const tick of geom.ticks) {
    acc.frontlineTicks.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: tick },
      properties: { entityId: entity.id, color, width: entity.width },
    });
  }

  pushShapeLabel(acc.labels, entity.id, entity.label, geom.labelPoint, color, 12, selected);
  if (selected) pushSelectionHandles(acc.handles, entity.id, entity.points);
}

function appendArrow(
  acc: Accumulator,
  entity: ArrowEntity,
  color: string,
  selected: boolean
): void {
  const geom = buildArrowGeometry(entity.points, entity.style, entity.width, entity.curved);
  if (!geom) return;

  if (geom.polygonRings) {
    acc.arrowPolys.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: geom.polygonRings },
      properties: {
        entityId: entity.id,
        color,
        opacity: entity.style === 'assault' ? 0.86 : 0.94,
        selected,
      },
    });
  }

  if (entity.style !== 'assault') {
    const strokeWidth = entity.style === 'supply' ? 3.2 * entity.width : 5.2 * entity.width;
    acc.arrowShafts.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: geom.centerLine },
      properties: {
        entityId: entity.id,
        color,
        style: entity.style,
        strokeWidth,
        selected,
      },
    });
  }

  pushShapeLabel(acc.labels, entity.id, entity.label, geom.labelPoint, color, 12, selected);
  if (selected) pushSelectionHandles(acc.handles, entity.id, entity.points);
}

function appendUnit(
  acc: Accumulator,
  entity: UnitEntity,
  faction: Faction | undefined,
  color: string,
  selected: boolean,
  resolvers: ImageResolvers
): void {
  const spec: UnitSymbolSpec = {
    symbolSystem: entity.symbolSystem,
    unitType: entity.unitType,
    echelon: entity.echelon,
    affiliation: faction?.affiliation ?? 'friend',
    color,
  };
  const { key, ready } = resolvers.resolveUnitIcon(spec);
  acc.usedImageKeys.add(key);
  if (!ready) return;

  acc.units.push({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: entity.position },
    properties: {
      entityId: entity.id,
      iconKey: key,
      scale: entity.scale,
      rotation: entity.rotation,
      label: entity.label,
      selected,
    },
  });
}

function appendText(
  acc: Accumulator,
  entity: TextEntity,
  color: string,
  selected: boolean
): void {
  acc.labels.push({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: entity.position },
    properties: {
      entityId: entity.id,
      label: entity.label || 'Label',
      color,
      fontSize: entity.fontSize,
      bold: entity.bold,
      halo: entity.halo,
      selected,
    },
  });
}

export function buildEntityFeatureCollections(
  doc: StratMapDocument,
  selectedEntityId: string | null,
  resolvers: ImageResolvers
): EntityFeatureBundle {
  const phase = getActivePhase(doc);
  const factionMap = new Map<string, Faction>();
  for (const f of doc.factions) factionMap.set(f.id, f);
  const fallbackFaction = doc.factions[0];

  const acc: Accumulator = {
    zonesSolid: [],
    zonesHatched: [],
    zonesOutline: [],
    frontlineRibbons: [],
    frontlines: [],
    frontlineTicks: [],
    arrowShafts: [],
    arrowPolys: [],
    units: [],
    labels: [],
    handles: [],
    usedImageKeys: new Set<string>(),
  };

  for (const entity of Object.values(phase.entities)) {
    if (!entity.visible) continue;
    const faction = factionMap.get(entity.factionId) ?? fallbackFaction;
    const color = faction?.color ?? '#2563eb';
    const selected = entity.id === selectedEntityId;

    switch (entity.kind) {
      case 'zone':
        appendZone(acc, entity, color, selected, resolvers);
        break;
      case 'frontline':
        appendFrontline(acc, entity, color, selected);
        break;
      case 'arrow':
        appendArrow(acc, entity, color, selected);
        break;
      case 'unit':
        appendUnit(acc, entity, faction, color, selected, resolvers);
        break;
      case 'text':
        appendText(acc, entity, color, selected);
        break;
    }
  }

  return {
    zonesSolid: fc(acc.zonesSolid),
    zonesHatched: fc(acc.zonesHatched),
    zonesOutline: fc(acc.zonesOutline),
    frontlineRibbons: fc(acc.frontlineRibbons),
    frontlines: fc(acc.frontlines),
    frontlineTicks: fc(acc.frontlineTicks),
    arrowShafts: fc(acc.arrowShafts),
    arrowPolys: fc(acc.arrowPolys),
    units: fc(acc.units),
    labels: fc(acc.labels),
    handles: fc(acc.handles),
    usedImageKeys: acc.usedImageKeys,
  };
}

function appendArrowDraft(
  draftPolys: Feature[],
  draftLines: Feature[],
  previewPoints: LngLat[],
  toolPresets: ToolPresets,
  color: string
): void {
  const geom = buildArrowGeometry(
    previewPoints,
    toolPresets.arrow.style,
    toolPresets.arrow.width,
    toolPresets.arrow.curved
  );
  if (!geom) return;
  if (geom.polygonRings) {
    draftPolys.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: geom.polygonRings },
      properties: { color },
    });
  }
  draftLines.push({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: geom.centerLine },
    properties: { color },
  });
}

function appendFrontlineDraft(
  draftLines: Feature[],
  previewPoints: LngLat[],
  toolPresets: ToolPresets,
  color: string
): void {
  const geom = buildFrontlineGeometry(
    previewPoints,
    toolPresets.frontline.style,
    toolPresets.frontline.flipSide,
    toolPresets.frontline.curved,
    toolPresets.frontline.width
  );
  if (!geom) return;
  draftLines.push({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: geom.line },
    properties: { color },
  });
  for (const tick of geom.ticks) {
    draftLines.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: tick },
      properties: { color },
    });
  }
}

function appendZoneDraft(
  draftPolys: Feature[],
  draftLines: Feature[],
  previewPoints: LngLat[],
  color: string
): void {
  const closed = previewPoints.length >= 3;
  if (closed) {
    draftPolys.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[...previewPoints, previewPoints[0]]] },
      properties: { color },
    });
  }
  draftLines.push({
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: closed ? [...previewPoints, previewPoints[0]] : previewPoints,
    },
    properties: { color },
  });
}

export function buildDraftFeatureCollections(
  activeTool: ToolId,
  draftPoints: LngLat[],
  cursorPoint: LngLat | null,
  toolPresets: ToolPresets,
  color: string
): DraftFeatureBundle {
  const draftPolys: Feature[] = [];
  const draftLines: Feature[] = [];
  const draftPts: Feature[] = [];

  const isMultiPoint =
    activeTool === 'arrow' || activeTool === 'frontline' || activeTool === 'zone';
  if (!isMultiPoint || draftPoints.length === 0) {
    return { draftPolys: fc([]), draftLines: fc([]), draftPts: fc([]) };
  }

  for (const pt of draftPoints) {
    draftPts.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: pt },
      properties: { color },
    });
  }

  const previewPoints = cursorPoint ? [...draftPoints, cursorPoint] : draftPoints;
  if (previewPoints.length < 2) {
    return { draftPolys: fc(draftPolys), draftLines: fc(draftLines), draftPts: fc(draftPts) };
  }

  if (activeTool === 'arrow') {
    appendArrowDraft(draftPolys, draftLines, previewPoints, toolPresets, color);
  } else if (activeTool === 'frontline') {
    appendFrontlineDraft(draftLines, previewPoints, toolPresets, color);
  } else {
    appendZoneDraft(draftPolys, draftLines, previewPoints, color);
  }

  return {
    draftPolys: fc(draftPolys),
    draftLines: fc(draftLines),
    draftPts: fc(draftPts),
  };
}
