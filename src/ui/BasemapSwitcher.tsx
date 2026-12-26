import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronUp, Globe2, Layers } from 'lucide-react';
import { BASEMAP_OPTIONS, MAP_ERAS } from '../core/basemaps';
import { OPTION_ACTIVE_CLASS, OPTION_IDLE_CLASS } from './InspectorControls';
import { useStratStore } from './useStratStore';

export function BasemapSwitcher() {
  const dialogId = useId();
  const basemapHeadingId = useId();

  const mapConfig = useStratStore((s) => s.doc.mapConfig);
  const updateMapConfig = useStratStore((s) => s.updateMapConfig);
  const [open, setOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const activeBasemap =
    BASEMAP_OPTIONS.find((b) => b.id === mapConfig.basemapId) ?? BASEMAP_OPTIONS[0];
  const activeEra = MAP_ERAS.find((e) => e.id === mapConfig.eraId) ?? MAP_ERAS[0];

  const closePopover = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    const closeIfOutside = (e: Event) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        closePopover(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closePopover(true);
      }
    };

    document.addEventListener('pointerdown', closeIfOutside);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', closeIfOutside);
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', closeIfOutside);
    };
  }, [open, closePopover]);

  return (
    <div ref={containerRef} className="pointer-events-none fixed bottom-3 left-3 z-20">
      {open && (
        <section
          id={dialogId}
          aria-label="Map layers and era settings"
          className="hud-panel pointer-events-auto mb-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl p-3 text-xs"
        >
          <div className="mb-3">
            <span
              id={basemapHeadingId}
              className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
            >
              Basemap Style
            </span>
            <div
              role="group"
              aria-labelledby={basemapHeadingId}
              className="grid grid-cols-2 gap-1.5"
            >
              {BASEMAP_OPTIONS.map((opt) => {
                const active = opt.id === mapConfig.basemapId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateMapConfig({ basemapId: opt.id })}
                    className={`ui-btn rounded-lg border px-2.5 py-2 text-left ${
                      active ? OPTION_ACTIVE_CLASS : OPTION_IDLE_CLASS
                    }`}
                  >
                    <div className="font-semibold">{opt.name}</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-[var(--text-muted)]">
                      {opt.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {activeBasemap.supportsVectorToggles && (
            <div className="mb-3 space-y-2 border-t border-[var(--border)] pt-2.5">
              <span className="block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Strategic Map Clutter
              </span>
              <label className="flex min-h-7 cursor-pointer items-center justify-between gap-2">
                <span className="text-xs font-medium">Show Modern Labels</span>
                <input
                  type="checkbox"
                  checked={mapConfig.showModernLabels}
                  onChange={(e) => updateMapConfig({ showModernLabels: e.target.checked })}
                  className="h-4 w-4 cursor-pointer rounded"
                />
              </label>
              <label className="flex min-h-7 cursor-pointer items-center justify-between gap-2">
                <span className="text-xs font-medium">Show Roads &amp; Buildings</span>
                <input
                  type="checkbox"
                  checked={mapConfig.showModernRoads}
                  onChange={(e) => updateMapConfig({ showModernRoads: e.target.checked })}
                  className="h-4 w-4 cursor-pointer rounded"
                />
              </label>
            </div>
          )}

          {/* Historical Era Extension Hook */}
          <div className="border-t border-[var(--border)] pt-2.5">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Historical Borders
              </span>
              <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                Extensible
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5">
              <Globe2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{activeEra.name}</div>
                <div className="truncate text-[10px] text-[var(--text-muted)]">
                  Historical eras ready to plug in later
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-label={`Basemap and era settings: ${activeBasemap.name}, ${activeEra.name}`}
        onClick={() => setOpen((v) => !v)}
        className="hud-panel ui-btn pointer-events-auto flex min-h-9 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--surface-hover)]"
      >
        <Layers className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <span>{activeBasemap.name}</span>
        <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
          {activeEra.yearLabel}
        </span>
        <ChevronUp
          className={`h-3.5 w-3.5 text-[var(--text-muted)] motion-safe:transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}
