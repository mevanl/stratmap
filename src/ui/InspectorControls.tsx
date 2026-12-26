import { useId, useRef } from 'react';
import { ArrowLeftRight, RotateCcw } from 'lucide-react';
import { ARROW_STYLES, FRONTLINE_STYLES } from '../core/defaults';
import type { ArrowStyle, Faction, FrontlineStyle, ZoneFillStyle } from '../core/types';

export const OPTION_ACTIVE_CLASS = 'border-[var(--accent)] bg-[var(--accent-soft)]';
export const OPTION_IDLE_CLASS =
  'border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]';

interface FactionPillsProps {
  title: string;
  factions: Faction[];
  activeFactionId: string;
  onSelect: (factionId: string) => void;
}

export function FactionPills({
  title,
  factions,
  activeFactionId,
  onSelect,
}: Readonly<FactionPillsProps>) {
  const headingId = useId();
  return (
    <div>
      <span
        id={headingId}
        className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
      >
        {title}
      </span>
      <div role="group" aria-labelledby={headingId} className="flex flex-wrap gap-1.5">
        {factions.map((f) => {
          const active = activeFactionId === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(f.id)}
              className={`ui-btn flex min-h-7 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium ${
                active ? OPTION_ACTIVE_CLASS : OPTION_IDLE_CLASS
              }`}
            >
              <span
                className="color-swatch h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: f.color }}
                aria-hidden="true"
              />
              <span className="max-w-24 truncate">{f.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface RangeFieldProps {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Optional hook called once per drag/key gesture to push a single undo snapshot */
  onGestureStart?: () => void;
  resetAction?: {
    visible: boolean;
    label: string;
    onReset: () => void;
  };
}

export function RangeField({
  label,
  valueText,
  value,
  min,
  max,
  step,
  onChange,
  onGestureStart,
  resetAction,
}: Readonly<RangeFieldProps>) {
  const id = useId();
  const gestureActiveRef = useRef(false);

  const ensureGestureStarted = () => {
    if (!gestureActiveRef.current) {
      gestureActiveRef.current = true;
      onGestureStart?.();
    }
  };

  const endGesture = () => {
    gestureActiveRef.current = false;
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label
          htmlFor={id}
          className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
        >
          {label}
        </label>
        <div className="flex items-center gap-1">
          <span className="font-mono text-[11px]">{valueText}</span>
          {resetAction?.visible && (
            <button
              type="button"
              onClick={resetAction.onReset}
              title={resetAction.label}
              aria-label={resetAction.label}
              className="ui-btn inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--surface-hover)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerUp={endGesture}
        onBlur={endGesture}
        onChange={(e) => {
          ensureGestureStarted();
          onChange(Number(e.target.value));
        }}
        className="w-full cursor-pointer"
      />
    </div>
  );
}

interface ArrowStyleFieldsProps {
  style: ArrowStyle;
  curved: boolean;
  width: number;
  onStyleChange: (style: ArrowStyle) => void;
  onCurvedChange: (curved: boolean) => void;
  onWidthChange: (width: number) => void;
  onGestureStart?: () => void;
}

export function ArrowStyleFields({
  style,
  curved,
  width,
  onStyleChange,
  onCurvedChange,
  onWidthChange,
  onGestureStart,
}: Readonly<ArrowStyleFieldsProps>) {
  const headingId = useId();
  return (
    <div className="space-y-3">
      <div>
        <span
          id={headingId}
          className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
        >
          Arrow Style
        </span>
        <div role="group" aria-labelledby={headingId} className="grid grid-cols-1 gap-1">
          {ARROW_STYLES.map((st) => {
            const active = style === st.id;
            return (
              <button
                key={st.id}
                type="button"
                aria-pressed={active}
                onClick={() => onStyleChange(st.id)}
                className={`ui-btn flex min-h-8 items-center justify-between rounded-lg border px-2.5 py-1.5 text-left ${
                  active ? `${OPTION_ACTIVE_CLASS} font-semibold` : OPTION_IDLE_CLASS
                }`}
              >
                <span>{st.label}</span>
                <span className="text-[10px] text-[var(--text-muted)]">{st.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex min-h-7 cursor-pointer items-center justify-between">
        <span className="font-medium">Smooth Curved Path</span>
        <input
          type="checkbox"
          checked={curved}
          onChange={(e) => onCurvedChange(e.target.checked)}
          className="h-4 w-4 cursor-pointer"
        />
      </label>

      <RangeField
        label="Thickness"
        valueText={`${width.toFixed(1)}x`}
        value={width}
        min={0.5}
        max={2.0}
        step={0.1}
        onChange={onWidthChange}
        onGestureStart={onGestureStart}
      />
    </div>
  );
}

interface FrontlineStyleFieldsProps {
  style: FrontlineStyle;
  flipSide: boolean;
  curved: boolean;
  width: number;
  onStyleChange: (style: FrontlineStyle) => void;
  onFlipSideToggle: () => void;
  onCurvedChange: (curved: boolean) => void;
  onWidthChange: (width: number) => void;
  onGestureStart?: () => void;
}

export function FrontlineStyleFields({
  style,
  flipSide,
  curved,
  width,
  onStyleChange,
  onFlipSideToggle,
  onCurvedChange,
  onWidthChange,
  onGestureStart,
}: Readonly<FrontlineStyleFieldsProps>) {
  const headingId = useId();
  return (
    <div className="space-y-3">
      <div>
        <span
          id={headingId}
          className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
        >
          Frontline Style
        </span>
        <div role="group" aria-labelledby={headingId} className="grid grid-cols-3 gap-1">
          {FRONTLINE_STYLES.map((st) => {
            const active = style === st.id;
            return (
              <button
                key={st.id}
                type="button"
                aria-pressed={active}
                onClick={() => onStyleChange(st.id)}
                className={`ui-btn min-h-8 rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold ${
                  active ? OPTION_ACTIVE_CLASS : OPTION_IDLE_CLASS
                }`}
              >
                {st.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        aria-pressed={flipSide}
        onClick={onFlipSideToggle}
        className="ui-btn flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 font-semibold hover:bg-[var(--surface-hover)]"
      >
        <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
        Flip Facing Side
      </button>

      <label className="flex min-h-7 cursor-pointer items-center justify-between">
        <span className="font-medium">Smooth Curved Line</span>
        <input
          type="checkbox"
          checked={curved}
          onChange={(e) => onCurvedChange(e.target.checked)}
          className="h-4 w-4 cursor-pointer"
        />
      </label>

      <RangeField
        label="Line Weight"
        valueText={`${width.toFixed(1)}x`}
        value={width}
        min={0.6}
        max={1.8}
        step={0.1}
        onChange={onWidthChange}
        onGestureStart={onGestureStart}
      />
    </div>
  );
}

interface ZoneStyleFieldsProps {
  fillStyle: ZoneFillStyle;
  opacity: number;
  borderWidth: number;
  onFillStyleChange: (fillStyle: ZoneFillStyle) => void;
  onOpacityChange: (opacity: number) => void;
  onBorderWidthChange: (borderWidth: number) => void;
  onGestureStart?: () => void;
}

const ZONE_FILLS: ZoneFillStyle[] = ['solid', 'hatched'];

export function ZoneStyleFields({
  fillStyle,
  opacity,
  borderWidth,
  onFillStyleChange,
  onOpacityChange,
  onBorderWidthChange,
  onGestureStart,
}: Readonly<ZoneStyleFieldsProps>) {
  const headingId = useId();
  return (
    <div className="space-y-3">
      <div>
        <span
          id={headingId}
          className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
        >
          Fill Pattern
        </span>
        <div
          role="group"
          aria-labelledby={headingId}
          className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1"
        >
          {ZONE_FILLS.map((fs) => {
            const active = fillStyle === fs;
            return (
              <button
                key={fs}
                type="button"
                aria-pressed={active}
                onClick={() => onFillStyleChange(fs)}
                className={`ui-btn min-h-7 rounded-md py-1.5 text-xs font-semibold capitalize ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {fs}
              </button>
            );
          })}
        </div>
      </div>

      <RangeField
        label="Opacity"
        valueText={`${Math.round(opacity * 100)}%`}
        value={opacity}
        min={0.08}
        max={0.75}
        step={0.02}
        onChange={onOpacityChange}
        onGestureStart={onGestureStart}
      />

      <RangeField
        label="Border Width"
        valueText={`${borderWidth}px`}
        value={borderWidth}
        min={0}
        max={5}
        step={0.5}
        onChange={onBorderWidthChange}
        onGestureStart={onGestureStart}
      />
    </div>
  );
}

interface TextStyleFieldsProps {
  fontSize: number;
  bold: boolean;
  halo: boolean;
  onFontSizeChange: (fontSize: number) => void;
  onBoldChange: (bold: boolean) => void;
  onHaloChange: (halo: boolean) => void;
  onGestureStart?: () => void;
}

export function TextStyleFields({
  fontSize,
  bold,
  halo,
  onFontSizeChange,
  onBoldChange,
  onHaloChange,
  onGestureStart,
}: Readonly<TextStyleFieldsProps>) {
  return (
    <div className="space-y-3">
      <RangeField
        label="Font Size"
        valueText={`${fontSize}px`}
        value={fontSize}
        min={11}
        max={32}
        step={1}
        onChange={onFontSizeChange}
        onGestureStart={onGestureStart}
      />
      <label className="flex min-h-7 cursor-pointer items-center justify-between">
        <span className="font-medium">Bold</span>
        <input
          type="checkbox"
          checked={bold}
          onChange={(e) => onBoldChange(e.target.checked)}
          className="h-4 w-4 cursor-pointer"
        />
      </label>
      <label className="flex min-h-7 cursor-pointer items-center justify-between">
        <span className="font-medium">Contrast Halo</span>
        <input
          type="checkbox"
          checked={halo}
          onChange={(e) => onHaloChange(e.target.checked)}
          className="h-4 w-4 cursor-pointer"
        />
      </label>
    </div>
  );
}
