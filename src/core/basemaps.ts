import type { LayerSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import type { BasemapId, EraId } from './types';

export interface BasemapOption {
  id: BasemapId;
  name: string;
  description: string;
  supportsVectorToggles: boolean;
}

export const BASEMAP_OPTIONS: BasemapOption[] = [
  {
    id: 'strategic',
    name: 'Strategic',
    description: 'Clean vector • toggle clutter',
    supportsVectorToggles: true,
  },
  {
    id: 'topo',
    name: 'Topographic',
    description: 'Elevation & terrain relief',
    supportsVectorToggles: false,
  },
  {
    id: 'osm',
    name: 'Standard OSM',
    description: 'Classic street detail',
    supportsVectorToggles: false,
  },
  {
    id: 'satellite',
    name: 'Satellite',
    description: 'Aerial imagery tiles',
    supportsVectorToggles: false,
  },
];

/**
 * Era registry hook for future historical map extensions.
 * Additional historical eras (e.g., 1939, 1914, 1815, Ancient) can register
 * border GeoJSON/PMTiles sources or georeferenced raster overlays here.
 */
export interface MapEraDefinition {
  id: EraId;
  name: string;
  yearLabel: string;
  description: string;
  /** Optional future GeoJSON/vector border overlay URL */
  borderOverlayUrl?: string;
  /** Hide modern country boundaries when historical overlay is active */
  suppressModernBorders?: boolean;
}

export const MAP_ERAS: MapEraDefinition[] = [
  {
    id: 'modern',
    name: 'Modern Borders',
    yearLabel: 'Present',
    description: 'Current international borders via OpenStreetMap',
    suppressModernBorders: false,
  },
];

export function getEraDefinition(eraId: EraId): MapEraDefinition {
  return MAP_ERAS.find((e) => e.id === eraId) ?? MAP_ERAS[0];
}

function createRasterStyle(
  sourceId: string,
  tiles: string[],
  attribution: string,
  maxzoom = 19,
  background = '#cbd5e1'
): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      [sourceId]: {
        type: 'raster',
        tiles,
        tileSize: 256,
        maxzoom,
        attribution,
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': background },
      },
      {
        id: `${sourceId}-layer`,
        type: 'raster',
        source: sourceId,
        paint: {
          'raster-fade-duration': 150,
        },
      },
    ],
  };
}

export interface BasemapStyleResult {
  style: string | StyleSpecification;
}

export function getBasemapStyle(
  basemapId: BasemapId,
  isDarkUi: boolean
): BasemapStyleResult {
  switch (basemapId) {
    case 'strategic':
      return {
        style: isDarkUi
          ? 'https://tiles.openfreemap.org/styles/positron'
          : 'https://tiles.openfreemap.org/styles/liberty',
      };
    case 'topo':
      return {
        style: createRasterStyle(
          'opentopomap',
          ['https://tile.opentopomap.org/{z}/{x}/{y}.png'],
          'Map data: &copy; OpenStreetMap contributors, SRTM | Style: &copy; OpenTopoMap (CC-BY-SA)',
          17,
          isDarkUi ? '#1e293b' : '#dce6d9'
        ),
      };
    case 'osm':
      return {
        style: createRasterStyle(
          'osm-standard',
          ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          '&copy; OpenStreetMap contributors',
          19,
          isDarkUi ? '#1e293b' : '#aad3df'
        ),
      };
    case 'satellite':
      return {
        style: createRasterStyle(
          'esri-satellite',
          [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          ],
          'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
          18,
          '#0b1120'
        ),
      };
  }
}

const ROAD_OR_CLUTTER_TOKENS = [
  'road',
  'highway',
  'motorway',
  'tunnel',
  'bridge',
  'rail',
  'aeroway',
  'building',
  'poi',
];

const LABEL_TOKENS = [
  'label',
  'place',
  'city',
  'town',
  'country',
  'state',
  'water_name',
  'ocean',
  'continent',
  'peak',
];

function includesAny(text: string, tokens: readonly string[]): boolean {
  return tokens.some((token) => text.includes(token));
}

function setVisibilitySafe(map: MapLibreMap, layerId: string, visible: boolean): void {
  try {
    map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
  } catch {
    // Some third-party style sub-layers do not accept visibility overrides
  }
}

function setPaintSafe(map: MapLibreMap, layerId: string, prop: string, value: string): void {
  try {
    map.setPaintProperty(layerId, prop, value);
  } catch {
    // Ignore properties unsupported by a specific layer type
  }
}

function applyDarkLayerPalette(map: MapLibreMap, layer: LayerSpecification): void {
  const id = layer.id.toLowerCase();

  if (layer.type === 'background') {
    setPaintSafe(map, layer.id, 'background-color', '#182130');
    return;
  }

  if (layer.type === 'fill') {
    if (id.includes('water')) {
      setPaintSafe(map, layer.id, 'fill-color', '#0e1726');
    } else if (id.includes('building')) {
      setPaintSafe(map, layer.id, 'fill-color', '#253247');
    } else if (includesAny(id, ['landcover', 'landuse', 'park'])) {
      setPaintSafe(map, layer.id, 'fill-color', '#1c2738');
    }
    return;
  }

  if (layer.type === 'line') {
    if (includesAny(id, ['waterway', 'river'])) {
      setPaintSafe(map, layer.id, 'line-color', '#17253d');
    } else if (id.includes('boundary')) {
      setPaintSafe(map, layer.id, 'line-color', '#475569');
    } else if (includesAny(id, ROAD_OR_CLUTTER_TOKENS)) {
      setPaintSafe(map, layer.id, 'line-color', '#2d3b52');
    }
    return;
  }

  if (layer.type === 'symbol') {
    setPaintSafe(map, layer.id, 'text-color', '#cbd5e1');
    setPaintSafe(map, layer.id, 'text-halo-color', '#0f172a');
  }
}

/**
 * Applies strategic clutter toggles (modern roads, modern place labels),
 * future historical border suppression, and dark-mode vector toning.
 */
export function applyStrategicLayerVisibility(
  map: MapLibreMap,
  options: {
    basemapId: BasemapId;
    eraId: EraId;
    showModernRoads: boolean;
    showModernLabels: boolean;
    isDarkUi: boolean;
  }
): void {
  if (options.basemapId !== 'strategic') return;
  const style = map.getStyle();
  if (!style || !Array.isArray(style.layers)) return;

  const era = getEraDefinition(options.eraId);

  for (const layer of style.layers) {
    if (layer.id.startsWith('stratmap-')) continue;
    const id = layer.id.toLowerCase();

    if (includesAny(id, ROAD_OR_CLUTTER_TOKENS)) {
      setVisibilitySafe(map, layer.id, options.showModernRoads);
    } else if (layer.type === 'symbol' && includesAny(id, LABEL_TOKENS)) {
      setVisibilitySafe(map, layer.id, options.showModernLabels);
    }

    if (era.suppressModernBorders && id.includes('boundary')) {
      setVisibilitySafe(map, layer.id, false);
    }

    if (options.isDarkUi) {
      applyDarkLayerPalette(map, layer);
    }
  }
}
