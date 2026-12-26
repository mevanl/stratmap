import type { FeatureCollection, Geometry } from 'geojson';
import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';

export const SOURCE_IDS = {
  zonesSolid: 'stratmap-zones-solid',
  zonesHatched: 'stratmap-zones-hatched',
  zonesOutline: 'stratmap-zones-outline',
  frontlineRibbons: 'stratmap-frontline-ribbons',
  frontlines: 'stratmap-frontlines',
  frontlineTicks: 'stratmap-frontline-ticks',
  arrowsShaft: 'stratmap-arrows-shaft',
  arrowsPoly: 'stratmap-arrows-poly',
  units: 'stratmap-units',
  labels: 'stratmap-labels',
  draftPoly: 'stratmap-draft-poly',
  draftLine: 'stratmap-draft-line',
  draftPts: 'stratmap-draft-pts',
  handles: 'stratmap-handles',
} as const;

export const LAYER_IDS = {
  zonesSolid: 'stratmap-zones-solid',
  zonesHatched: 'stratmap-zones-hatched',
  zonesOutline: 'stratmap-zones-outline',
  frontlineRibbons: 'stratmap-frontline-ribbons',
  frontlinesCasing: 'stratmap-frontlines-casing',
  frontlines: 'stratmap-frontlines',
  frontlineTicks: 'stratmap-frontline-ticks',
  arrowsShaftCasing: 'stratmap-arrows-shaft-casing',
  arrowsShaft: 'stratmap-arrows-shaft',
  arrowsPoly: 'stratmap-arrows-poly',
  arrowsPolyOutline: 'stratmap-arrows-poly-outline',
  unitsSelected: 'stratmap-units-selected',
  units: 'stratmap-units',
  labels: 'stratmap-labels',
  draftPoly: 'stratmap-draft-poly',
  draftLine: 'stratmap-draft-line',
  draftPts: 'stratmap-draft-pts',
  handles: 'stratmap-handles',
} as const;

export const INTERACTIVE_LAYERS: readonly string[] = [
  LAYER_IDS.handles,
  LAYER_IDS.units,
  LAYER_IDS.labels,
  LAYER_IDS.arrowsPoly,
  LAYER_IDS.arrowsShaft,
  LAYER_IDS.frontlines,
  LAYER_IDS.zonesSolid,
  LAYER_IDS.zonesHatched,
];

const EMPTY_FC: FeatureCollection<Geometry> = {
  type: 'FeatureCollection',
  features: [],
};

const FONT_BOLD = ['Noto Sans Bold', 'Open Sans Bold', 'Arial Unicode MS Bold'];
const FONT_REGULAR = ['Noto Sans Regular', 'Open Sans Regular', 'Arial Unicode MS Regular'];

function getLabelThemeColors(isDarkUi: boolean) {
  return {
    unitText: isDarkUi ? '#f8fafc' : '#0f172a',
    halo: isDarkUi ? 'rgba(2,6,23,0.92)' : 'rgba(255,255,255,0.96)',
  };
}

function buildLayerSpecs(isDarkUi: boolean): LayerSpecification[] {
  const theme = getLabelThemeColors(isDarkUi);
  return [
    {
      id: LAYER_IDS.zonesSolid,
      type: 'fill',
      source: SOURCE_IDS.zonesSolid,
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] },
    },
    {
      id: LAYER_IDS.zonesHatched,
      type: 'fill',
      source: SOURCE_IDS.zonesHatched,
      paint: { 'fill-pattern': ['get', 'patternKey'], 'fill-opacity': ['get', 'opacity'] },
    },
    {
      id: LAYER_IDS.zonesOutline,
      type: 'line',
      source: SOURCE_IDS.zonesOutline,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['case', ['get', 'selected'], '#facc15', ['get', 'color']],
        'line-width': [
          'case',
          ['get', 'selected'],
          ['+', ['get', 'borderWidth'], 2],
          ['get', 'borderWidth'],
        ],
        'line-opacity': 0.92,
      },
    },
    {
      id: LAYER_IDS.frontlineRibbons,
      type: 'fill',
      source: SOURCE_IDS.frontlineRibbons,
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.2 },
    },
    {
      id: LAYER_IDS.frontlinesCasing,
      type: 'line',
      source: SOURCE_IDS.frontlines,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['case', ['get', 'selected'], '#facc15', '#ffffff'],
        'line-width': ['+', ['*', ['get', 'width'], 4.2], 3.2],
        'line-opacity': 0.9,
      },
    },
    {
      id: LAYER_IDS.frontlines,
      type: 'line',
      source: SOURCE_IDS.frontlines,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['*', ['get', 'width'], 4.2],
        'line-dasharray': [
          'case',
          ['==', ['get', 'style'], 'dashed'],
          ['literal', [2.4, 1.8]],
          ['literal', [1, 0]],
        ],
      },
    },
    {
      id: LAYER_IDS.frontlineTicks,
      type: 'line',
      source: SOURCE_IDS.frontlineTicks,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': ['*', ['get', 'width'], 2.6] },
    },
    {
      id: LAYER_IDS.arrowsShaftCasing,
      type: 'line',
      source: SOURCE_IDS.arrowsShaft,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['case', ['get', 'selected'], '#facc15', '#ffffff'],
        'line-width': ['+', ['get', 'strokeWidth'], 3.2],
        'line-opacity': 0.85,
      },
    },
    {
      id: LAYER_IDS.arrowsShaft,
      type: 'line',
      source: SOURCE_IDS.arrowsShaft,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['get', 'strokeWidth'],
        'line-dasharray': [
          'match',
          ['get', 'style'],
          'supply',
          ['literal', [1.2, 1.4]],
          'airborne',
          ['literal', [0.8, 1.5]],
          'naval',
          ['literal', [3, 1.2, 0.8, 1.2]],
          ['literal', [2.4, 1.4]],
        ],
      },
    },
    {
      id: LAYER_IDS.arrowsPoly,
      type: 'fill',
      source: SOURCE_IDS.arrowsPoly,
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] },
    },
    {
      id: LAYER_IDS.arrowsPolyOutline,
      type: 'line',
      source: SOURCE_IDS.arrowsPoly,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['case', ['get', 'selected'], '#facc15', '#ffffff'],
        'line-width': ['case', ['get', 'selected'], 3.4, 1.8],
        'line-opacity': 0.95,
      },
    },
    {
      id: LAYER_IDS.unitsSelected,
      type: 'circle',
      source: SOURCE_IDS.units,
      filter: ['==', ['get', 'selected'], true],
      paint: {
        'circle-radius': ['*', ['get', 'scale'], 27],
        'circle-color': 'rgba(250, 204, 21, 0.22)',
        'circle-stroke-color': '#facc15',
        'circle-stroke-width': 2.8,
      },
    },
    {
      id: LAYER_IDS.units,
      type: 'symbol',
      source: SOURCE_IDS.units,
      layout: {
        'icon-image': ['get', 'iconKey'],
        'icon-size': ['get', 'scale'],
        'icon-rotate': ['get', 'rotation'],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'text-field': ['get', 'label'],
        'text-font': FONT_BOLD,
        'text-size': 12,
        'text-offset': ['literal', [0, 2.2]],
        'text-anchor': 'top',
        'text-allow-overlap': true,
        'text-optional': true,
      },
      paint: {
        'text-color': theme.unitText,
        'text-halo-color': theme.halo,
        'text-halo-width': 2,
      },
    },
    {
      id: LAYER_IDS.labels,
      type: 'symbol',
      source: SOURCE_IDS.labels,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['case', ['get', 'bold'], ['literal', FONT_BOLD], ['literal', FONT_REGULAR]],
        'text-size': ['get', 'fontSize'],
        'text-allow-overlap': true,
        'text-ignore-placement': false,
      },
      paint: {
        'text-color': ['case', ['get', 'selected'], '#facc15', ['get', 'color']],
        'text-halo-color': ['case', ['get', 'halo'], theme.halo, 'rgba(0,0,0,0)'],
        'text-halo-width': ['case', ['get', 'halo'], 2.2, 0],
      },
    },
    {
      id: LAYER_IDS.draftPoly,
      type: 'fill',
      source: SOURCE_IDS.draftPoly,
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.34 },
    },
    {
      id: LAYER_IDS.draftLine,
      type: 'line',
      source: SOURCE_IDS.draftLine,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [2, 1.5] },
    },
    {
      id: LAYER_IDS.draftPts,
      type: 'circle',
      source: SOURCE_IDS.draftPts,
      paint: {
        'circle-radius': 5,
        'circle-color': '#ffffff',
        'circle-stroke-color': ['get', 'color'],
        'circle-stroke-width': 2.5,
      },
    },
    {
      id: LAYER_IDS.handles,
      type: 'circle',
      source: SOURCE_IDS.handles,
      paint: {
        'circle-radius': 6.5,
        'circle-color': '#ffffff',
        'circle-stroke-color': '#0f172a',
        'circle-stroke-width': 2.5,
      },
    },
  ];
}

export function ensureTacticalLayers(map: MapLibreMap, isDarkUi: boolean): void {
  for (const id of Object.values(SOURCE_IDS)) {
    if (!map.getSource(id)) {
      map.addSource(id, { type: 'geojson', data: EMPTY_FC });
    }
  }
  for (const spec of buildLayerSpecs(isDarkUi)) {
    if (!map.getLayer(spec.id)) {
      map.addLayer(spec);
    }
  }
}

/**
 * Updates theme-sensitive text/halo colors on tactical layers without reloading the basemap.
 */
export function updateTacticalThemePaint(map: MapLibreMap, isDarkUi: boolean): void {
  const theme = getLabelThemeColors(isDarkUi);
  if (map.getLayer(LAYER_IDS.units)) {
    map.setPaintProperty(LAYER_IDS.units, 'text-color', theme.unitText);
    map.setPaintProperty(LAYER_IDS.units, 'text-halo-color', theme.halo);
  }
  if (map.getLayer(LAYER_IDS.labels)) {
    map.setPaintProperty(LAYER_IDS.labels, 'text-halo-color', [
      'case',
      ['get', 'halo'],
      theme.halo,
      'rgba(0,0,0,0)',
    ]);
  }
}
