import { useRef } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  MoveUpRight,
  Pentagon,
  Plus,
  Shield,
  Trash2,
  Type,
  Waypoints,
} from 'lucide-react';
import { UNIT_TYPES } from '../core/defaults';
import type { Affiliation, BattleEntity, Faction } from '../core/types';
import { OPTION_ACTIVE_CLASS, OPTION_IDLE_CLASS } from './InspectorControls';
import { useStratStore } from './useStratStore';

interface ForcesLayersPanelProps {
  factions: Faction[];
  activeFactionId: string;
  entities: BattleEntity[];
  onFocusEntity: (id: string) => void;
}

function getEntitySummary(entity: BattleEntity): string {
  if (entity.label.trim()) return entity.label.trim();
  switch (entity.kind) {
    case 'unit': {
      const meta = UNIT_TYPES.find((u) => u.id === entity.unitType);
      return meta ? meta.name : 'Unit';
    }
    case 'arrow':
      return `${entity.style[0].toUpperCase()}${entity.style.slice(1)} Arrow`;
    case 'frontline':
      return 'Frontline';
    case 'zone':
      return 'Control Zone';
    case 'text':
      return 'Text Label';
  }
}

function EntityKindIcon({ kind }: Readonly<{ kind: BattleEntity['kind'] }>) {
  const cls = 'h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]';
  switch (kind) {
    case 'unit':
      return <Shield className={cls} aria-hidden="true" />;
    case 'arrow':
      return <MoveUpRight className={cls} aria-hidden="true" />;
    case 'frontline':
      return <Waypoints className={cls} aria-hidden="true" />;
    case 'zone':
      return <Pentagon className={cls} aria-hidden="true" />;
    case 'text':
      return <Type className={cls} aria-hidden="true" />;
  }
}

interface FactionRowProps {
  faction: Faction;
  isActive: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onUpdate: (patch: Partial<Omit<Faction, 'id'>>, recordHistory: boolean) => void;
  onBeginGesture: () => void;
  onDelete: () => void;
}

function FactionRow({
  faction,
  isActive,
  canDelete,
  onSelect,
  onUpdate,
  onBeginGesture,
  onDelete,
}: Readonly<FactionRowProps>) {
  const nameEditingRef = useRef(false);
  const colorEditingRef = useRef(false);

  return (
    <li
      className={`flex items-center gap-1 rounded-lg border p-1.5 ${
        isActive ? OPTION_ACTIVE_CLASS : OPTION_IDLE_CLASS
      }`}
    >
      {/* Dedicated keyboard-accessible active force selector button */}
      <button
        type="button"
        aria-pressed={isActive}
        aria-label={`Select ${faction.name} as active force`}
        title={isActive ? `${faction.name} (Active)` : `Activate ${faction.name}`}
        onClick={onSelect}
        className={`ui-btn inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
          isActive
            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
            : 'border-[var(--border-strong)] bg-[var(--surface-solid)] text-transparent hover:border-[var(--accent)]'
        }`}
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <input
        type="color"
        value={faction.color}
        aria-label={`${faction.name} color`}
        onBlur={() => {
          colorEditingRef.current = false;
        }}
        onChange={(e) => {
          if (!colorEditingRef.current) {
            colorEditingRef.current = true;
            onBeginGesture();
          }
          onUpdate({ color: e.target.value }, false);
        }}
        className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
      />

      <input
        type="text"
        value={faction.name}
        aria-label={`Rename ${faction.name}`}
        onBlur={() => {
          nameEditingRef.current = false;
        }}
        onChange={(e) => {
          if (!nameEditingRef.current) {
            nameEditingRef.current = true;
            onBeginGesture();
          }
          onUpdate({ name: e.target.value }, false);
        }}
        className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-xs font-semibold focus:bg-[var(--surface-solid)]"
      />

      <select
        value={faction.affiliation}
        aria-label={`${faction.name} NATO frame shape`}
        title="NATO frame shape"
        onChange={(e) => onUpdate({ affiliation: e.target.value as Affiliation }, true)}
        className="ui-input h-6 px-1 text-[10px] font-medium"
      >
        <option value="friend">Rect</option>
        <option value="hostile">Diam</option>
        <option value="neutral">Sq</option>
        <option value="unknown">Unk</option>
      </select>

      {canDelete && (
        <button
          type="button"
          aria-label={`Remove ${faction.name}`}
          title={`Remove ${faction.name}`}
          onClick={onDelete}
          className="ui-btn inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-red-500/15 hover:text-[var(--danger)]"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

export function ForcesLayersPanel({
  factions,
  activeFactionId,
  entities,
  onFocusEntity,
}: Readonly<ForcesLayersPanelProps>) {
  const setActiveFaction = useStratStore((s) => s.setActiveFaction);
  const addFaction = useStratStore((s) => s.addFaction);
  const updateFaction = useStratStore((s) => s.updateFaction);
  const deleteFaction = useStratStore((s) => s.deleteFaction);
  const beginDragHistory = useStratStore((s) => s.beginDragHistory);
  const selectEntity = useStratStore((s) => s.selectEntity);
  const updateEntity = useStratStore((s) => s.updateEntity);
  const deleteEntity = useStratStore((s) => s.deleteEntity);

  const getFaction = (id: string) => factions.find((f) => f.id === id) ?? factions[0];

  return (
    <>
      <section aria-label="Forces and factions">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Forces / Factions
          </h3>
          <button
            type="button"
            onClick={() => addFaction()}
            className="ui-btn inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        </div>

        <ul className="space-y-1.5">
          {factions.map((f) => (
            <FactionRow
              key={f.id}
              faction={f}
              isActive={f.id === activeFactionId}
              canDelete={factions.length > 1}
              onSelect={() => setActiveFaction(f.id)}
              onBeginGesture={beginDragHistory}
              onUpdate={(patch, recordHistory) => updateFaction(f.id, patch, recordHistory)}
              onDelete={() => deleteFaction(f.id)}
            />
          ))}
        </ul>
      </section>

      <section aria-label="Map elements" className="border-t border-[var(--border)] pt-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Map Elements ({entities.length})
          </h3>
        </div>

        {entities.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-4 text-center text-[11px] text-[var(--text-muted)]">
            Pick a tool above (<kbd className="font-mono font-semibold">U</kbd> Unit,{' '}
            <kbd className="font-mono font-semibold">A</kbd> Arrow,{' '}
            <kbd className="font-mono font-semibold">F</kbd> Frontline,{' '}
            <kbd className="font-mono font-semibold">Z</kbd> Zone) and click on the map to begin.
          </div>
        ) : (
          <ul className="space-y-1">
            {entities.map((ent) => {
              const faction = getFaction(ent.factionId);
              const summary = getEntitySummary(ent);
              return (
                <li
                  key={ent.id}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 hover:border-[var(--border-strong)]"
                >
                  <span
                    className="color-swatch h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: faction.color }}
                    aria-hidden="true"
                  />
                  <EntityKindIcon kind={ent.kind} />
                  <button
                    type="button"
                    onClick={() => {
                      selectEntity(ent.id);
                      onFocusEntity(ent.id);
                    }}
                    className={`ui-btn min-h-6 min-w-0 flex-1 truncate rounded px-1 text-left text-xs font-medium ${
                      ent.visible ? '' : 'line-through opacity-50'
                    }`}
                  >
                    {summary}
                  </button>
                  <button
                    type="button"
                    aria-label={ent.visible ? `Hide ${summary}` : `Show ${summary}`}
                    title={ent.visible ? 'Hide' : 'Show'}
                    onClick={() => updateEntity(ent.id, { visible: !ent.visible })}
                    className="ui-btn inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                  >
                    {ent.visible ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${summary}`}
                    title="Delete"
                    onClick={() => deleteEntity(ent.id)}
                    className="ui-btn inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-red-500/15 hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
