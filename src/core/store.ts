import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  createDefaultToolPresets,
  createEmptyDocument,
  createId,
  FACTION_PALETTE,
  sanitizeHexColor,
} from './defaults';
import { loadCachedDocument, saveCachedDocument } from './persistence';
import type {
  Affiliation,
  BattleEntity,
  BattlePhase,
  CameraState,
  Faction,
  LngLat,
  MapConfig,
  StratMapDocument,
  ToolId,
  ToolPresets,
} from './types';

const MAX_HISTORY = 60;

export type SaveStatus = 'saved' | 'saving' | 'error';

export type EntityPatch = Partial<Omit<BattleEntity, 'id' | 'kind' | 'createdAt'>> &
  Record<string, unknown>;

export interface StratMapState {
  doc: StratMapDocument;
  hydrated: boolean;
  saveStatus: SaveStatus;

  activeTool: ToolId;
  activeFactionId: string;
  selectedEntityId: string | null;
  draftPoints: LngLat[];
  cursorPoint: LngLat | null;
  toolPresets: ToolPresets;

  past: StratMapDocument[];
  future: StratMapDocument[];

  /** Status message & monotonic nonce so repeated identical announcements still fire */
  announcement: string;
  announcementNonce: number;
  /** Monotonic counter forcing camera jump when loading a saved/new map */
  cameraSyncNonce: number;
  /** Monotonic counter triggering automatic fitBounds to imported entities */
  fitBoundsNonce: number;

  // Lifecycle
  hydrateFromCache: () => Promise<void>;
  newMap: () => void;
  loadDocument: (
    doc: StratMapDocument,
    announceText?: string,
    options?: { fitToEntities?: boolean }
  ) => void;

  // Selection & tools
  setActiveTool: (tool: ToolId) => void;
  setActiveFaction: (factionId: string) => void;
  selectEntity: (entityId: string | null) => void;
  updateToolPreset: <K extends keyof ToolPresets>(
    key: K,
    patch: Partial<ToolPresets[K]>
  ) => void;

  // Draft drawing state
  addDraftPoint: (pt: LngLat) => void;
  popDraftPoint: () => void;
  setCursorPoint: (pt: LngLat | null) => void;
  clearDraft: () => void;

  // Document mutations
  setTitle: (title: string, recordHistory?: boolean) => void;
  setCamera: (camera: CameraState) => void;
  updateMapConfig: (patch: Partial<MapConfig>) => void;

  // Factions
  addFaction: (name?: string, color?: string, affiliation?: Affiliation) => Faction;
  updateFaction: (
    id: string,
    patch: Partial<Omit<Faction, 'id'>>,
    recordHistory?: boolean
  ) => void;
  deleteFaction: (id: string) => void;

  // Entities
  addEntity: (entity: BattleEntity, selectAfterAdd?: boolean) => void;
  completeDraftEntity: (entity: BattleEntity, announceText: string) => void;
  updateEntity: (id: string, patch: EntityPatch, recordHistory?: boolean) => void;
  beginDragHistory: () => void;
  deleteEntity: (id: string) => void;
  duplicateEntity: (id: string) => void;

  // History
  undo: () => void;
  redo: () => void;
  announce: (msg: string) => void;
}

export function getActivePhase(doc: StratMapDocument): BattlePhase {
  return doc.phases.find((p) => p.id === doc.activePhaseId) ?? doc.phases[0];
}

export function getEntityById(
  phase: BattlePhase,
  entityId: string | null | undefined
): BattleEntity | null {
  if (!entityId || !Object.hasOwn(phase.entities, entityId)) return null;
  return phase.entities[entityId] ?? null;
}

function updateActivePhase(
  doc: StratMapDocument,
  updater: (entities: Record<string, BattleEntity>) => Record<string, BattleEntity>
): StratMapDocument {
  const phase = getActivePhase(doc);
  const nextEntities = updater(phase.entities);
  return {
    ...doc,
    updatedAt: Date.now(),
    phases: doc.phases.map((p) => (p.id === phase.id ? { ...p, entities: nextEntities } : p)),
  };
}

function pushHistory(past: StratMapDocument[], snapshot: StratMapDocument): StratMapDocument[] {
  if (past.at(-1) === snapshot) return past;
  const next = [...past, snapshot];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

function reconcileFactionId(doc: StratMapDocument, currentId: string): string {
  return doc.factions.some((f) => f.id === currentId) ? currentId : doc.factions[0].id;
}

function computeDuplicateOffset(zoom: number): number {
  const safeZoom = Number.isFinite(zoom) ? zoom : 4.5;
  const scaled = 0.35 / 2 ** Math.max(0, safeZoom - 4.5);
  return Math.max(0.0005, Math.min(0.6, scaled));
}

function clampLat(lat: number): number {
  return Math.max(-84, Math.min(84, lat));
}

export interface CreateStoreOptions {
  enablePersistence?: boolean;
  loadCached?: () => Promise<StratMapDocument | null>;
  saveCached?: (doc: StratMapDocument) => Promise<void>;
  autoSaveDebounceMs?: number;
}

export function createStratMapStore(options: CreateStoreOptions = {}): StoreApi<StratMapState> {
  const {
    enablePersistence = true,
    loadCached = loadCachedDocument,
    saveCached = saveCachedDocument,
    autoSaveDebounceMs = 400,
  } = options;

  const initialDoc = createEmptyDocument();
  let hydrationPromise: Promise<void> | null = null;
  let hasLocalMutation = false;
  let lastSavedDocRef: StratMapDocument = initialDoc;
  let saveVersion = 0;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const store = createStore<StratMapState>((set, get) => ({
    doc: initialDoc,
    hydrated: !enablePersistence,
    saveStatus: 'saved',

    activeTool: 'select',
    activeFactionId: initialDoc.factions[0].id,
    selectedEntityId: null,
    draftPoints: [],
    cursorPoint: null,
    toolPresets: createDefaultToolPresets(),

    past: [],
    future: [],

    announcement: '',
    announcementNonce: 0,
    cameraSyncNonce: 0,
    fitBoundsNonce: 0,

    hydrateFromCache: async () => {
      if (!enablePersistence) return;
      if (hydrationPromise) return hydrationPromise;

      hydrationPromise = (async () => {
        const cached = await loadCached();
        // Do not overwrite user edits or loaded files made while IndexedDB was reading
        if (cached && !hasLocalMutation) {
          lastSavedDocRef = cached;
          set((state) => ({
            doc: cached,
            hydrated: true,
            activeFactionId: cached.factions[0]?.id ?? state.activeFactionId,
            selectedEntityId: null,
            past: [],
            future: [],
            cameraSyncNonce: state.cameraSyncNonce + 1,
          }));
        } else {
          set({ hydrated: true });
        }
      })();

      return hydrationPromise;
    },

    newMap: () => {
      hasLocalMutation = true;
      const fresh = createEmptyDocument();
      set((state) => ({
        doc: fresh,
        activeTool: 'select',
        activeFactionId: fresh.factions[0].id,
        selectedEntityId: null,
        draftPoints: [],
        cursorPoint: null,
        past: [],
        future: [],
        cameraSyncNonce: state.cameraSyncNonce + 1,
        announcement: 'Created new battle map',
        announcementNonce: state.announcementNonce + 1,
      }));
    },

    loadDocument: (doc, announceText = 'Battle map loaded', options) => {
      hasLocalMutation = true;
      const shouldFit = Boolean(options?.fitToEntities);
      set((state) => ({
        doc: { ...doc, updatedAt: Date.now() },
        activeTool: 'select',
        activeFactionId: doc.factions[0]?.id ?? state.activeFactionId,
        selectedEntityId: null,
        draftPoints: [],
        cursorPoint: null,
        past: [],
        future: [],
        cameraSyncNonce: shouldFit ? state.cameraSyncNonce : state.cameraSyncNonce + 1,
        fitBoundsNonce: shouldFit ? state.fitBoundsNonce + 1 : state.fitBoundsNonce,
        announcement: announceText,
        announcementNonce: state.announcementNonce + 1,
      }));
    },

    setActiveTool: (tool) => {
      set({
        activeTool: tool,
        draftPoints: [],
        cursorPoint: null,
        ...(tool === 'select' ? {} : { selectedEntityId: null }),
      });
    },

    setActiveFaction: (factionId) => set({ activeFactionId: factionId }),

    selectEntity: (entityId) => set({ selectedEntityId: entityId }),

    updateToolPreset: (key, patch) => {
      set((state) => ({
        toolPresets: {
          ...state.toolPresets,
          [key]: { ...state.toolPresets[key], ...patch },
        },
      }));
    },

    addDraftPoint: (pt) => set((state) => ({ draftPoints: [...state.draftPoints, pt] })),
    popDraftPoint: () => set((state) => ({ draftPoints: state.draftPoints.slice(0, -1) })),
    setCursorPoint: (pt) => set({ cursorPoint: pt }),
    clearDraft: () => set({ draftPoints: [], cursorPoint: null }),

    setTitle: (title, recordHistory = false) => {
      hasLocalMutation = true;
      set((state) => ({
        ...(recordHistory ? { past: pushHistory(state.past, state.doc), future: [] } : {}),
        doc: { ...state.doc, title, updatedAt: Date.now() },
      }));
    },

    setCamera: (camera) => {
      hasLocalMutation = true;
      set((state) => ({
        doc: { ...state.doc, camera },
      }));
    },

    updateMapConfig: (patch) => {
      hasLocalMutation = true;
      set((state) => ({
        doc: {
          ...state.doc,
          updatedAt: Date.now(),
          mapConfig: { ...state.doc.mapConfig, ...patch },
        },
      }));
    },

    addFaction: (name, color, affiliation = 'neutral') => {
      hasLocalMutation = true;
      const existing = get().doc.factions;
      const nextColor = sanitizeHexColor(
        color ?? FACTION_PALETTE[existing.length % FACTION_PALETTE.length]
      );
      const faction: Faction = {
        id: createId('faction'),
        name: name ?? `Force ${existing.length + 1}`,
        color: nextColor,
        affiliation,
      };
      set((state) => ({
        past: pushHistory(state.past, state.doc),
        future: [],
        activeFactionId: faction.id,
        doc: {
          ...state.doc,
          updatedAt: Date.now(),
          factions: [...state.doc.factions, faction],
        },
        announcement: `Added faction ${faction.name}`,
        announcementNonce: state.announcementNonce + 1,
      }));
      return faction;
    },

    updateFaction: (id, patch, recordHistory = true) => {
      hasLocalMutation = true;
      const sanitizedPatch: Partial<Omit<Faction, 'id'>> = {
        ...patch,
        ...(patch.color === undefined ? {} : { color: sanitizeHexColor(patch.color) }),
      };
      set((state) => {
        if (!state.doc.factions.some((f) => f.id === id)) return state;
        return {
          ...(recordHistory ? { past: pushHistory(state.past, state.doc), future: [] } : {}),
          doc: {
            ...state.doc,
            updatedAt: Date.now(),
            factions: state.doc.factions.map((f) =>
              f.id === id ? { ...f, ...sanitizedPatch } : f
            ),
          },
        };
      });
    },

    deleteFaction: (id) => {
      const state = get();
      if (state.doc.factions.length <= 1) return;
      if (!state.doc.factions.some((f) => f.id === id)) return;

      hasLocalMutation = true;
      const remaining = state.doc.factions.filter((f) => f.id !== id);
      const fallbackId = remaining[0].id;

      // Migrate deleted faction across ALL phases so non-active phases stay consistent
      const migratedPhases = state.doc.phases.map((phase) => {
        const updated: Record<string, BattleEntity> = {};
        for (const [eid, ent] of Object.entries(phase.entities)) {
          updated[eid] = ent.factionId === id ? { ...ent, factionId: fallbackId } : ent;
        }
        return { ...phase, entities: updated };
      });

      set({
        past: pushHistory(state.past, state.doc),
        future: [],
        doc: {
          ...state.doc,
          updatedAt: Date.now(),
          factions: remaining,
          phases: migratedPhases,
        },
        activeFactionId: state.activeFactionId === id ? fallbackId : state.activeFactionId,
        announcement: 'Removed faction',
        announcementNonce: state.announcementNonce + 1,
      });
    },

    addEntity: (entity, selectAfterAdd = true) => {
      hasLocalMutation = true;
      set((state) => ({
        past: pushHistory(state.past, state.doc),
        future: [],
        selectedEntityId: selectAfterAdd ? entity.id : state.selectedEntityId,
        draftPoints: [],
        cursorPoint: null,
        doc: updateActivePhase(state.doc, (entities) => ({
          ...entities,
          [entity.id]: entity,
        })),
      }));
    },

    completeDraftEntity: (entity, announceText) => {
      hasLocalMutation = true;
      set((state) => ({
        past: pushHistory(state.past, state.doc),
        future: [],
        activeTool: 'select',
        selectedEntityId: entity.id,
        draftPoints: [],
        cursorPoint: null,
        doc: updateActivePhase(state.doc, (entities) => ({
          ...entities,
          [entity.id]: entity,
        })),
        announcement: announceText,
        announcementNonce: state.announcementNonce + 1,
      }));
    },

    beginDragHistory: () => {
      set((state) => ({
        past: pushHistory(state.past, state.doc),
        future: [],
      }));
    },

    updateEntity: (id, patch, recordHistory = true) => {
      hasLocalMutation = true;
      set((state) => {
        const phase = getActivePhase(state.doc);
        const current = getEntityById(phase, id);
        if (!current) return state;

        // Guard immutable identity fields so callers can never corrupt entity discriminant
        const safePatch = { ...patch };
        delete safePatch.id;
        delete safePatch.kind;
        delete safePatch.createdAt;
        const merged: BattleEntity = { ...current, ...safePatch };

        return {
          ...(recordHistory ? { past: pushHistory(state.past, state.doc), future: [] } : {}),
          doc: updateActivePhase(state.doc, (entities) => ({
            ...entities,
            [id]: merged,
          })),
        };
      });
    },

    deleteEntity: (id) => {
      hasLocalMutation = true;
      set((state) => {
        const phase = getActivePhase(state.doc);
        if (!getEntityById(phase, id)) return state;
        const next = { ...phase.entities };
        delete next[id];
        return {
          past: pushHistory(state.past, state.doc),
          future: [],
          selectedEntityId: state.selectedEntityId === id ? null : state.selectedEntityId,
          doc: updateActivePhase(state.doc, () => next),
          announcement: 'Deleted element',
          announcementNonce: state.announcementNonce + 1,
        };
      });
    },

    duplicateEntity: (id) => {
      const state = get();
      const phase = getActivePhase(state.doc);
      const original = getEntityById(phase, id);
      if (!original) return;

      hasLocalMutation = true;
      const offset = computeDuplicateOffset(state.doc.camera.zoom);
      const dLat = -offset * 0.6;
      const copyId = createId(original.kind);

      let cloned: BattleEntity;
      if (original.kind === 'unit' || original.kind === 'text') {
        cloned = {
          ...original,
          id: copyId,
          createdAt: Date.now(),
          position: [original.position[0] + offset, clampLat(original.position[1] + dLat)],
        };
      } else {
        // Compute rigid latitude delta so shapes never squash near polar limits
        const minLat = Math.min(...original.points.map((p) => p[1]));
        const maxLat = Math.max(...original.points.map((p) => p[1]));
        const rigidDLat = Math.max(-84 - minLat, Math.min(84 - maxLat, dLat));
        cloned = {
          ...original,
          id: copyId,
          createdAt: Date.now(),
          points: original.points.map(([lng, lat]) => [lng + offset, lat + rigidDLat]),
        };
      }

      set({
        past: pushHistory(state.past, state.doc),
        future: [],
        selectedEntityId: copyId,
        doc: updateActivePhase(state.doc, (entities) => ({
          ...entities,
          [copyId]: cloned,
        })),
        announcement: 'Duplicated element',
        announcementNonce: state.announcementNonce + 1,
      });
    },

    undo: () => {
      set((state) => {
        const previous = state.past.at(-1);
        if (!previous) return state;
        const nextPast = state.past.slice(0, -1);
        const nextPhase = getActivePhase(previous);
        return {
          doc: previous,
          past: nextPast,
          future: [state.doc, ...state.future].slice(0, MAX_HISTORY),
          activeFactionId: reconcileFactionId(previous, state.activeFactionId),
          selectedEntityId: getEntityById(nextPhase, state.selectedEntityId)
            ? state.selectedEntityId
            : null,
          draftPoints: [],
          cursorPoint: null,
          announcement: 'Undid last change',
          announcementNonce: state.announcementNonce + 1,
        };
      });
    },

    redo: () => {
      set((state) => {
        if (state.future.length === 0) return state;
        const next = state.future[0];
        const nextFuture = state.future.slice(1);
        const nextPhase = getActivePhase(next);
        return {
          doc: next,
          past: pushHistory(state.past, state.doc),
          future: nextFuture,
          activeFactionId: reconcileFactionId(next, state.activeFactionId),
          selectedEntityId: getEntityById(nextPhase, state.selectedEntityId)
            ? state.selectedEntityId
            : null,
          draftPoints: [],
          cursorPoint: null,
          announcement: 'Redid change',
          announcementNonce: state.announcementNonce + 1,
        };
      });
    },

    announce: (msg) =>
      set((state) => ({
        announcement: msg,
        announcementNonce: state.announcementNonce + 1,
      })),
  }));

  if (enablePersistence) {
    store.subscribe((state) => {
      if (!state.hydrated) return;
      if (state.doc === lastSavedDocRef) return;
      lastSavedDocRef = state.doc;

      const targetVersion = ++saveVersion;
      if (state.saveStatus !== 'saving') {
        queueMicrotask(() => {
          if (saveVersion === targetVersion && store.getState().saveStatus !== 'saving') {
            store.setState({ saveStatus: 'saving' });
          }
        });
      }

      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const snapshot = store.getState().doc;
        saveCached(snapshot)
          .then(() => {
            if (saveVersion === targetVersion) {
              store.setState({ saveStatus: 'saved' });
            }
          })
          .catch((err) => {
            console.error('[StratMap] Auto-save failed:', err);
            if (saveVersion === targetVersion) {
              store.setState({ saveStatus: 'error' });
            }
          });
      }, autoSaveDebounceMs);
    });
  }

  return store;
}

export const stratMapStore = createStratMapStore();
