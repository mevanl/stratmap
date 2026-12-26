import { useId, useRef } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import type { BattleEntity, Faction } from '../core/types';
import {
  ArrowStyleFields,
  FactionPills,
  FrontlineStyleFields,
  RangeField,
  TextStyleFields,
  ZoneStyleFields,
} from './InspectorControls';
import { SymbolPicker } from './SymbolPicker';
import { useStratStore } from './useStratStore';

interface EntityInspectorProps {
  entity: BattleEntity;
  factions: Faction[];
}

function getLabelPlaceholder(kind: BattleEntity['kind']): string {
  if (kind === 'unit') return 'e.g. 1st Panzer Div.';
  if (kind === 'arrow') return 'e.g. Operation Overlord';
  return 'Optional label…';
}

export function EntityInspector({ entity, factions }: Readonly<EntityInspectorProps>) {
  const labelInputId = useId();
  const labelEditStartedRef = useRef(false);

  const updateEntity = useStratStore((s) => s.updateEntity);
  const beginDragHistory = useStratStore((s) => s.beginDragHistory);
  const duplicateEntity = useStratStore((s) => s.duplicateEntity);
  const deleteEntity = useStratStore((s) => s.deleteEntity);

  const entityFaction = factions.find((f) => f.id === entity.factionId) ?? factions[0];

  const handleLabelChange = (value: string) => {
    if (!labelEditStartedRef.current) {
      labelEditStartedRef.current = true;
      beginDragHistory();
    }
    updateEntity(entity.id, { label: value }, false);
  };

  return (
    <div className="space-y-3.5">
      <FactionPills
        title="Faction"
        factions={factions}
        activeFactionId={entity.factionId}
        onSelect={(factionId) => updateEntity(entity.id, { factionId })}
      />

      <div>
        <label
          htmlFor={labelInputId}
          className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
        >
          {entity.kind === 'text' ? 'Label Text' : 'Name / Designation'}
        </label>
        <input
          id={labelInputId}
          type="text"
          value={entity.label}
          placeholder={getLabelPlaceholder(entity.kind)}
          onBlur={() => {
            labelEditStartedRef.current = false;
          }}
          onChange={(e) => handleLabelChange(e.target.value)}
          className="ui-input w-full px-2.5 py-1.5 text-xs"
        />
      </div>

      {entity.kind === 'unit' && (
        <>
          <SymbolPicker
            symbolSystem={entity.symbolSystem}
            unitType={entity.unitType}
            echelon={entity.echelon}
            color={entityFaction.color}
            affiliation={entityFaction.affiliation}
            onChange={(patch) => updateEntity(entity.id, patch)}
          />

          <div className="space-y-2.5 border-t border-[var(--border)] pt-3">
            <RangeField
              label="Size"
              valueText={`${Math.round(entity.scale * 100)}%`}
              value={entity.scale}
              min={0.6}
              max={1.8}
              step={0.05}
              onGestureStart={beginDragHistory}
              onChange={(scale) => updateEntity(entity.id, { scale }, false)}
            />
            <RangeField
              label="Rotation"
              valueText={`${entity.rotation}°`}
              value={entity.rotation}
              min={-180}
              max={180}
              step={5}
              onGestureStart={beginDragHistory}
              onChange={(rotation) => updateEntity(entity.id, { rotation }, false)}
              resetAction={{
                visible: entity.rotation !== 0,
                label: 'Reset rotation',
                onReset: () => updateEntity(entity.id, { rotation: 0 }),
              }}
            />
          </div>
        </>
      )}

      {entity.kind === 'arrow' && (
        <div className="space-y-3 border-t border-[var(--border)] pt-3">
          <ArrowStyleFields
            style={entity.style}
            curved={entity.curved}
            width={entity.width}
            onGestureStart={beginDragHistory}
            onStyleChange={(style) => updateEntity(entity.id, { style })}
            onCurvedChange={(curved) => updateEntity(entity.id, { curved })}
            onWidthChange={(width) => updateEntity(entity.id, { width }, false)}
          />
          <p className="text-[11px] text-[var(--text-muted)]">
            Tip: Drag the white waypoint handles on the map to reshape the curve, or drag the arrow body to move it.
          </p>
        </div>
      )}

      {entity.kind === 'frontline' && (
        <div className="border-t border-[var(--border)] pt-3">
          <FrontlineStyleFields
            style={entity.style}
            flipSide={entity.flipSide}
            curved={entity.curved}
            width={entity.width}
            onGestureStart={beginDragHistory}
            onStyleChange={(style) => updateEntity(entity.id, { style })}
            onFlipSideToggle={() => updateEntity(entity.id, { flipSide: !entity.flipSide })}
            onCurvedChange={(curved) => updateEntity(entity.id, { curved })}
            onWidthChange={(width) => updateEntity(entity.id, { width }, false)}
          />
        </div>
      )}

      {entity.kind === 'zone' && (
        <div className="border-t border-[var(--border)] pt-3">
          <ZoneStyleFields
            fillStyle={entity.fillStyle}
            opacity={entity.opacity}
            borderWidth={entity.borderWidth}
            onGestureStart={beginDragHistory}
            onFillStyleChange={(fillStyle) => updateEntity(entity.id, { fillStyle })}
            onOpacityChange={(opacity) => updateEntity(entity.id, { opacity }, false)}
            onBorderWidthChange={(borderWidth) => updateEntity(entity.id, { borderWidth }, false)}
          />
        </div>
      )}

      {entity.kind === 'text' && (
        <div className="border-t border-[var(--border)] pt-3">
          <TextStyleFields
            fontSize={entity.fontSize}
            bold={entity.bold}
            halo={entity.halo}
            onGestureStart={beginDragHistory}
            onFontSizeChange={(fontSize) => updateEntity(entity.id, { fontSize }, false)}
            onBoldChange={(bold) => updateEntity(entity.id, { bold })}
            onHaloChange={(halo) => updateEntity(entity.id, { halo })}
          />
        </div>
      )}

      <div className="flex items-center gap-1.5 border-t border-[var(--border)] pt-3">
        <button
          type="button"
          onClick={() => duplicateEntity(entity.id)}
          className="ui-btn flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] py-1.5 font-semibold hover:bg-[var(--surface-hover)]"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          Duplicate
        </button>
        <button
          type="button"
          onClick={() => deleteEntity(entity.id)}
          className="ui-btn flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 py-1.5 font-semibold text-[var(--danger)] hover:bg-red-500/20"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete
        </button>
      </div>
    </div>
  );
}
