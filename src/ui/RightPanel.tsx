import { useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getActivePhase, getEntityById } from '../core/store';
import type { BattleEntity, ToolId } from '../core/types';
import { EntityInspector } from './EntityInspector';
import { ForcesLayersPanel } from './ForcesLayersPanel';
import { ToolBrushPanel } from './ToolBrushPanel';
import { useStratStore } from './useStratStore';

interface RightPanelProps {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  onFocusEntity: (id: string) => void;
}

function getPanelHeading(selectedEntity: BattleEntity | null, activeTool: ToolId): string {
  if (selectedEntity) {
    return `Edit ${selectedEntity.kind[0].toUpperCase()}${selectedEntity.kind.slice(1)}`;
  }
  if (activeTool !== 'select') {
    return `${activeTool[0].toUpperCase()}${activeTool.slice(1)} Settings`;
  }
  return 'Forces & Layers';
}

export function RightPanel({
  collapsed,
  onCollapsedChange,
  onFocusEntity,
}: Readonly<RightPanelProps>) {
  const expandBtnRef = useRef<HTMLButtonElement | null>(null);
  const collapseBtnRef = useRef<HTMLButtonElement | null>(null);

  // Subscribe only to the slices needed (prevents re-rendering on every map pan/zoom)
  const factions = useStratStore((s) => s.doc.factions);
  const entitiesRecord = useStratStore((s) => getActivePhase(s.doc).entities);
  const activeTool = useStratStore((s) => s.activeTool);
  const activeFactionId = useStratStore((s) => s.activeFactionId);
  const selectedEntityId = useStratStore((s) => s.selectedEntityId);
  const selectEntity = useStratStore((s) => s.selectEntity);

  const selectedEntity = useMemo(
    () =>
      selectedEntityId && Object.hasOwn(entitiesRecord, selectedEntityId)
        ? entitiesRecord[selectedEntityId]
        : null,
    [entitiesRecord, selectedEntityId]
  );

  const sortedEntities = useMemo(() => {
    if (collapsed) return [];
    return Object.values(entitiesRecord).toSorted((a, b) => b.createdAt - a.createdAt);
  }, [entitiesRecord, collapsed]);

  const activeFaction = factions.find((f) => f.id === activeFactionId) ?? factions[0];

  const handleCollapse = () => {
    onCollapsedChange(true);
    requestAnimationFrame(() => expandBtnRef.current?.focus());
  };

  const handleExpand = () => {
    onCollapsedChange(false);
    requestAnimationFrame(() => collapseBtnRef.current?.focus());
  };

  const handleCloseInspector = () => {
    selectEntity(null);
    requestAnimationFrame(() => collapseBtnRef.current?.focus());
  };

  if (collapsed) {
    return (
      <div className="pointer-events-none fixed top-3 right-3 z-20">
        <button
          ref={expandBtnRef}
          type="button"
          onClick={handleExpand}
          aria-label="Expand inspector panel"
          aria-expanded={false}
          title="Expand inspector panel"
          className="hud-panel ui-btn pointer-events-auto flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold hover:bg-[var(--surface-hover)]"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Panel</span>
        </button>
      </div>
    );
  }

  // Keep entity lookup helper referenced cleanly
  const hasSelected = Boolean(
    selectedEntity && getEntityById({ id: '', name: '', order: 0, entities: entitiesRecord }, selectedEntity.id)
  );
  const headerTitle = getPanelHeading(hasSelected ? selectedEntity : null, activeTool);

  return (
    <aside
      aria-label="Battle inspector and layers"
      className="hud-panel fixed top-16 right-3 z-30 flex max-h-[calc(100dvh-10rem)] w-[min(19rem,calc(100vw-1.5rem))] flex-col rounded-xl text-xs md:top-3 md:z-20 md:max-h-[calc(100dvh-9rem)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <h2 className="text-xs font-bold tracking-wide uppercase">{headerTitle}</h2>
        <div className="flex items-center gap-1">
          {selectedEntity && (
            <button
              type="button"
              onClick={handleCloseInspector}
              title="Close inspector"
              aria-label="Close inspector"
              className="ui-btn inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            ref={collapseBtnRef}
            type="button"
            onClick={handleCollapse}
            title="Collapse panel"
            aria-label="Collapse panel"
            aria-expanded={true}
            className="ui-btn inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="scroller flex-1 space-y-4 overflow-y-auto p-3">
        {selectedEntity && <EntityInspector entity={selectedEntity} factions={factions} />}

        {!selectedEntity && activeTool !== 'select' && (
          <ToolBrushPanel
            activeTool={activeTool}
            factions={factions}
            activeFaction={activeFaction}
          />
        )}

        {!selectedEntity && activeTool === 'select' && (
          <ForcesLayersPanel
            factions={factions}
            activeFactionId={activeFaction.id}
            entities={sortedEntities}
            onFocusEntity={onFocusEntity}
          />
        )}
      </div>
    </aside>
  );
}
