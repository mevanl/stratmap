import { useId, useMemo } from 'react';
import { ECHELONS, UNIT_TYPES } from '../core/defaults';
import { renderUnitSymbolDataUrl } from '../core/symbols';
import type { Affiliation, EchelonId, SymbolSystem, UnitTypeId } from '../core/types';

interface SymbolPickerProps {
  symbolSystem: SymbolSystem;
  unitType: UnitTypeId;
  echelon: EchelonId;
  color: string;
  affiliation: Affiliation;
  onChange: (patch: {
    symbolSystem?: SymbolSystem;
    unitType?: UnitTypeId;
    echelon?: EchelonId;
  }) => void;
}

const SYMBOL_SYSTEMS: { id: SymbolSystem; label: string }[] = [
  { id: 'nato', label: 'NATO APP-6' },
  { id: 'generic', label: 'Wargame Icons' },
];

export function SymbolPicker({
  symbolSystem,
  unitType,
  echelon,
  color,
  affiliation,
  onChange,
}: Readonly<SymbolPickerProps>) {
  const systemHeadingId = useId();
  const typeHeadingId = useId();
  const echelonSelectId = useId();

  // Render previews via data-URL <img> so untrusted SVG markup can never execute scripts or collide on DOM IDs
  const previews = useMemo(() => {
    return UNIT_TYPES.map((meta) => ({
      meta,
      src: renderUnitSymbolDataUrl(
        {
          symbolSystem,
          unitType: meta.id,
          echelon: 'none',
          color,
          affiliation,
        },
        24
      ),
    }));
  }, [symbolSystem, color, affiliation]);

  const showEchelon = unitType !== 'naval' && unitType !== 'air';

  return (
    <div className="space-y-3">
      <div>
        <span
          id={systemHeadingId}
          className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
        >
          Symbol Set
        </span>
        <div
          role="group"
          aria-labelledby={systemHeadingId}
          className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1"
        >
          {SYMBOL_SYSTEMS.map(({ id, label }) => {
            const active = symbolSystem === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ symbolSystem: id })}
                className={`ui-btn rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span
          id={typeHeadingId}
          className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
        >
          Unit Type
        </span>
        <div
          role="group"
          aria-labelledby={typeHeadingId}
          className="grid grid-cols-3 gap-1.5"
        >
          {previews.map(({ meta, src }) => {
            const active = unitType === meta.id;
            return (
              <button
                key={meta.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ unitType: meta.id })}
                title={meta.name}
                className={`ui-btn flex flex-col items-center justify-center gap-1 rounded-lg border p-1.5 text-center ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex h-9 w-11 items-center justify-center" aria-hidden="true">
                  <img
                    src={src}
                    alt=""
                    draggable={false}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <span className="w-full truncate text-[10px] font-medium leading-tight">
                  {meta.shortName}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {showEchelon && (
        <div>
          <label
            htmlFor={echelonSelectId}
            className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
          >
            Echelon / Size
          </label>
          <select
            id={echelonSelectId}
            value={echelon}
            onChange={(e) => onChange({ echelon: e.target.value as EchelonId })}
            className="ui-input w-full px-2.5 py-1.5 text-xs font-medium"
          >
            {ECHELONS.map((ec) => (
              <option key={ec.id} value={ec.id}>
                {ec.name} {ec.id === 'none' ? '' : `(${ec.marker})`}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
