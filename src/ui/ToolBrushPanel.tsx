import { useId } from 'react';
import type { Faction, ToolId } from '../core/types';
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

interface ToolBrushPanelProps {
  activeTool: Exclude<ToolId, 'select'>;
  factions: Faction[];
  activeFaction: Faction;
}

export function ToolBrushPanel({
  activeTool,
  factions,
  activeFaction,
}: Readonly<ToolBrushPanelProps>) {
  const unitLabelId = useId();
  const toolPresets = useStratStore((s) => s.toolPresets);
  const setActiveFaction = useStratStore((s) => s.setActiveFaction);
  const updateToolPreset = useStratStore((s) => s.updateToolPreset);

  return (
    <div className="space-y-3.5">
      <FactionPills
        title="Active Force"
        factions={factions}
        activeFactionId={activeFaction.id}
        onSelect={setActiveFaction}
      />

      {activeTool === 'unit' && (
        <>
          <SymbolPicker
            symbolSystem={toolPresets.unit.symbolSystem}
            unitType={toolPresets.unit.unitType}
            echelon={toolPresets.unit.echelon}
            color={activeFaction.color}
            affiliation={activeFaction.affiliation}
            onChange={(patch) => updateToolPreset('unit', patch)}
          />

          <RangeField
            label="Default Size"
            valueText={`${Math.round(toolPresets.unit.scale * 100)}%`}
            value={toolPresets.unit.scale}
            min={0.6}
            max={1.8}
            step={0.05}
            onChange={(scale) => updateToolPreset('unit', { scale })}
          />

          <div>
            <label
              htmlFor={unitLabelId}
              className="mb-1 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
            >
              Default Unit Label
            </label>
            <input
              id={unitLabelId}
              type="text"
              value={toolPresets.unit.label}
              onChange={(e) => updateToolPreset('unit', { label: e.target.value })}
              placeholder="Optional (e.g. 1st Inf)"
              className="ui-input w-full px-2.5 py-1.5 text-xs"
            />
          </div>
        </>
      )}

      {activeTool === 'arrow' && (
        <ArrowStyleFields
          style={toolPresets.arrow.style}
          curved={toolPresets.arrow.curved}
          width={toolPresets.arrow.width}
          onStyleChange={(style) => updateToolPreset('arrow', { style })}
          onCurvedChange={(curved) => updateToolPreset('arrow', { curved })}
          onWidthChange={(width) => updateToolPreset('arrow', { width })}
        />
      )}

      {activeTool === 'frontline' && (
        <FrontlineStyleFields
          style={toolPresets.frontline.style}
          flipSide={toolPresets.frontline.flipSide}
          curved={toolPresets.frontline.curved}
          width={toolPresets.frontline.width}
          onStyleChange={(style) => updateToolPreset('frontline', { style })}
          onFlipSideToggle={() =>
            updateToolPreset('frontline', { flipSide: !toolPresets.frontline.flipSide })
          }
          onCurvedChange={(curved) => updateToolPreset('frontline', { curved })}
          onWidthChange={(width) => updateToolPreset('frontline', { width })}
        />
      )}

      {activeTool === 'zone' && (
        <ZoneStyleFields
          fillStyle={toolPresets.zone.fillStyle}
          opacity={toolPresets.zone.opacity}
          borderWidth={toolPresets.zone.borderWidth}
          onFillStyleChange={(fillStyle) => updateToolPreset('zone', { fillStyle })}
          onOpacityChange={(opacity) => updateToolPreset('zone', { opacity })}
          onBorderWidthChange={(borderWidth) => updateToolPreset('zone', { borderWidth })}
        />
      )}

      {activeTool === 'text' && (
        <TextStyleFields
          fontSize={toolPresets.text.fontSize}
          bold={toolPresets.text.bold}
          halo={toolPresets.text.halo}
          onFontSizeChange={(fontSize) => updateToolPreset('text', { fontSize })}
          onBoldChange={(bold) => updateToolPreset('text', { bold })}
          onHaloChange={(halo) => updateToolPreset('text', { halo })}
        />
      )}
    </div>
  );
}
