import { describe, expect, it, vi } from 'vitest';
import { createEmptyDocument } from '../defaults';
import { createStratMapStore, getActivePhase } from '../store';
import type { UnitEntity } from '../types';

function makeUnit(id: string, factionId = 'faction-blue'): UnitEntity {
  return {
    id,
    kind: 'unit',
    factionId,
    label: '1st Inf',
    visible: true,
    createdAt: Date.now(),
    position: [10, 50],
    symbolSystem: 'nato',
    unitType: 'infantry',
    echelon: 'division',
    scale: 1,
    rotation: 0,
  };
}

describe('StratMap store & undo/redo invariants', () => {
  it('reconciles activeFactionId when undoing addFaction', () => {
    const store = createStratMapStore({ enablePersistence: false });
    const added = store.getState().addFaction('Green Corps', '#10b981', 'neutral');
    expect(store.getState().activeFactionId).toBe(added.id);

    store.getState().undo();
    const state = store.getState();
    expect(state.doc.factions.some((f) => f.id === added.id)).toBe(false);
    expect(state.doc.factions.some((f) => f.id === state.activeFactionId)).toBe(true);
  });

  it('migrates deleted faction references across ALL phases', () => {
    const store = createStratMapStore({ enablePersistence: false });
    const doc = createEmptyDocument();
    doc.phases.push({
      id: 'phase-2',
      name: 'Phase 2',
      order: 1,
      entities: {
        'u-p2': makeUnit('u-p2', 'faction-red'),
      },
    });
    doc.phases[0].entities['u-p1'] = makeUnit('u-p1', 'faction-red');
    store.getState().loadDocument(doc);

    store.getState().deleteFaction('faction-red');

    const updated = store.getState().doc;
    expect(updated.phases[0].entities['u-p1'].factionId).toBe('faction-blue');
    expect(updated.phases[1].entities['u-p2'].factionId).toBe('faction-blue');
  });

  it('deduplicates consecutive identical snapshots in beginDragHistory', () => {
    const store = createStratMapStore({ enablePersistence: false });
    store.getState().beginDragHistory();
    store.getState().beginDragHistory();
    expect(store.getState().past).toHaveLength(1);
  });

  it('scales duplicateEntity offset by camera zoom and clamps near poles', () => {
    const store = createStratMapStore({ enablePersistence: false });
    store.getState().setCamera({ center: [10, 83.9], zoom: 12, bearing: 0, pitch: 0 });
    store.getState().addEntity({ ...makeUnit('u-polar'), position: [10, 83.9] });

    store.getState().duplicateEntity('u-polar');
    const entities = Object.values(getActivePhase(store.getState().doc).entities);
    expect(entities).toHaveLength(2);
    const clone = entities.find((e) => e.id !== 'u-polar') as UnitEntity;
    // At zoom 12, offset should be tiny (~0.002°), not 0.35°!
    expect(Math.abs(clone.position[0] - 10)).toBeLessThan(0.01);
    expect(clone.position[1]).toBeLessThanOrEqual(84);
  });

  it('prevents hydrateFromCache from overwriting edits made during async IndexedDB read', async () => {
    let resolveLoad!: (doc: ReturnType<typeof createEmptyDocument> | null) => void;
    const loadCached = vi.fn(
      () =>
        new Promise<ReturnType<typeof createEmptyDocument> | null>((r) => {
          resolveLoad = r;
        })
    );
    const saveCached = vi.fn(async () => {});

    const store = createStratMapStore({
      enablePersistence: true,
      loadCached,
      saveCached,
      autoSaveDebounceMs: 10,
    });

    const p1 = store.getState().hydrateFromCache();
    const p2 = store.getState().hydrateFromCache();
    expect(loadCached).toHaveBeenCalledTimes(1);

    // User edits map before IndexedDB resolves
    store.getState().setTitle('My Fresh Map');
    const staleDoc = createEmptyDocument('Old Cached Map');
    resolveLoad(staleDoc);
    await Promise.all([p1, p2]);

    expect(store.getState().doc.title).toBe('My Fresh Map');
  });
});
