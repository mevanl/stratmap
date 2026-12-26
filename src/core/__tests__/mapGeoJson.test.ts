import { describe, expect, it } from 'vitest';
import { createDefaultToolPresets, createEmptyDocument } from '../defaults';
import { buildDraftFeatureCollections, buildEntityFeatureCollections } from '../mapGeoJson';

describe('mapGeoJson builders', () => {
  it('builds features for all 5 entity kinds, skips hidden ones, and emits handles for selected shape', () => {
    const doc = createEmptyDocument();
    doc.phases[0].entities = {
      u1: {
        id: 'u1',
        kind: 'unit',
        factionId: 'faction-blue',
        label: '1st Inf',
        visible: true,
        createdAt: 1,
        position: [10, 50],
        symbolSystem: 'nato',
        unitType: 'infantry',
        echelon: 'division',
        scale: 1,
        rotation: 0,
      },
      uHidden: {
        id: 'uHidden',
        kind: 'unit',
        factionId: 'faction-blue',
        label: 'Hidden',
        visible: false,
        createdAt: 2,
        position: [11, 50],
        symbolSystem: 'nato',
        unitType: 'armor',
        echelon: 'corps',
        scale: 1,
        rotation: 0,
      },
      a1: {
        id: 'a1',
        kind: 'arrow',
        factionId: 'faction-red',
        label: 'Spearhead',
        visible: true,
        createdAt: 3,
        points: [
          [10, 50],
          [12, 51],
          [14, 50.5],
        ],
        style: 'assault',
        width: 1,
        curved: true,
      },
      f1: {
        id: 'f1',
        kind: 'frontline',
        factionId: 'faction-blue',
        label: 'East Line',
        visible: true,
        createdAt: 4,
        points: [
          [9, 48],
          [9, 52],
        ],
        style: 'fortified',
        flipSide: false,
        curved: false,
        width: 1,
      },
      z1: {
        id: 'z1',
        kind: 'zone',
        factionId: 'faction-red',
        label: 'Pocket',
        visible: true,
        createdAt: 5,
        points: [
          [5, 45],
          [7, 45],
          [7, 47],
          [5, 47],
        ],
        fillStyle: 'hatched',
        opacity: 0.3,
        borderWidth: 2,
      },
      t1: {
        id: 't1',
        kind: 'text',
        factionId: 'faction-neutral',
        label: 'Sector A',
        visible: true,
        createdAt: 6,
        position: [8, 49],
        fontSize: 16,
        bold: true,
        halo: true,
      },
    };

    const bundle = buildEntityFeatureCollections(doc, 'a1', {
      resolveUnitIcon: () => ({ key: 'unit:mock', ready: true }),
      resolveHatchPattern: (c) => `hatch:${c}`,
    });

    expect(bundle.units.features).toHaveLength(1);
    expect(bundle.arrowPolys.features).toHaveLength(1);
    expect(bundle.frontlines.features).toHaveLength(1);
    expect(bundle.frontlineTicks.features.length).toBeGreaterThan(0);
    expect(bundle.zonesHatched.features).toHaveLength(1);
    expect(bundle.labels.features).toHaveLength(4); // Spearhead, East Line, Pocket, Sector A
    expect(bundle.handles.features).toHaveLength(3); // 3 waypoints on selected arrow a1
    expect(bundle.usedImageKeys.has('unit:mock')).toBe(true);
    expect(bundle.usedImageKeys.has('hatch:#dc2626')).toBe(true);
  });

  it('builds live draft previews for arrows and zones', () => {
    const presets = createDefaultToolPresets();
    const arrowDraft = buildDraftFeatureCollections(
      'arrow',
      [[10, 50]],
      [12, 51],
      presets,
      '#2563eb'
    );
    expect(arrowDraft.draftPts.features).toHaveLength(1);
    expect(arrowDraft.draftPolys.features).toHaveLength(1);

    const zoneDraft = buildDraftFeatureCollections(
      'zone',
      [
        [10, 50],
        [12, 50],
      ],
      [11, 52],
      presets,
      '#dc2626'
    );
    expect(zoneDraft.draftPolys.features).toHaveLength(1);
    expect(zoneDraft.draftLines.features).toHaveLength(1);
  });
});
