import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ClipboardPaste,
  Download,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { buildAiPromptTemplate } from '../core/aiSpec';
import {
  downloadDocumentFile,
  formatImportSummary,
  readDocumentFileWithReport,
} from '../core/persistence';
import { getActivePhase, stratMapStore } from '../core/store';
import {
  setThemePreference,
  toggleLightDarkTheme,
  type ThemePreference,
} from '../core/theme';
import { useStratStore, useThemeState } from './useStratStore';

interface TopBarProps {
  onExportPng: () => Promise<void>;
  onOpenPasteModal: () => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

const THEME_OPTIONS: { id: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { id: 'system', label: 'System', Icon: Monitor },
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
];

export function TopBar({
  onExportPng,
  onOpenPasteModal,
  onNotice,
  onError,
}: Readonly<TopBarProps>) {
  const menuId = useId();

  // Narrow slice subscriptions avoid re-rendering TopBar on map pan/zoom
  const title = useStratStore((s) => s.doc.title);
  const entityCount = useStratStore((s) => Object.keys(getActivePhase(s.doc).entities).length);
  const saveStatus = useStratStore((s) => s.saveStatus);
  const setTitle = useStratStore((s) => s.setTitle);
  const beginDragHistory = useStratStore((s) => s.beginDragHistory);
  const newMap = useStratStore((s) => s.newMap);
  const loadDocument = useStratStore((s) => s.loadDocument);
  const announce = useStratStore((s) => s.announce);

  const { resolved: resolvedTheme, preference: themePref } = useThemeState();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [exporting, setExporting] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const titleEditingRef = useRef(false);

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenuOpen(false);
    setConfirmNew(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  // Surface IndexedDB write failures on narrow screens where the status badge is hidden
  useEffect(() => {
    if (saveStatus === 'error') {
      onError('Auto-cache failed in browser storage. Use Save .stratmap.json to back up your map.');
    }
  }, [saveStatus, onError]);

  useEffect(() => {
    if (!menuOpen) return;

    const onPointerDown = (e: PointerEvent) => {
      if (!menuContainerRef.current?.contains(e.target as Node)) {
        closeMenu(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }

      if (e.key === 'Tab') {
        closeMenu(false);
        return;
      }

      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = [
        ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
          '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)'
        ) ?? []),
      ];
      if (items.length === 0) return;

      e.preventDefault();
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      let next = 0;
      if (e.key === 'End') next = items.length - 1;
      else if (e.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length;
      else if (e.key === 'ArrowUp') next = idx <= 0 ? items.length - 1 : idx - 1;
      items[next].focus();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [menuOpen, closeMenu]);

  const handleToggleMenu = () => {
    if (menuOpen) {
      closeMenu(false);
    } else {
      setMenuOpen(true);
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMenuOpen(true);
      requestAnimationFrame(() => {
        const first = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
        first?.focus();
      });
    }
  };

  const handleSaveJson = () => {
    downloadDocumentFile(stratMapStore.getState().doc);
    announce('Saved battle map file');
    closeMenu(true);
  };

  const handleOpenFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await readDocumentFileWithReport(file);
      const summary = formatImportSummary(result);
      loadDocument(result.doc, summary, { fitToEntities: result.shouldFitCamera });
      onNotice(summary);
      closeMenu(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to open file.');
    }
  };

  const handleCopyAiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildAiPromptTemplate());
      announce('Copied AI battle map prompt to clipboard');
      onNotice('Copied AI prompt to clipboard — paste into any LLM!');
      closeMenu(true);
    } catch {
      onError('Could not access clipboard. Open Paste / AI JSON to copy or view the schema.');
    }
  };

  const handleExportPng = async () => {
    setExporting(true);
    closeMenu(false);
    try {
      await onExportPng();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to export PNG.');
    } finally {
      setExporting(false);
    }
  };

  const handleNewMap = () => {
    if (entityCount > 0 && !confirmNew) {
      setConfirmNew(true);
      announce('Click New Battle Map again to confirm clearing the current map');
      return;
    }
    newMap();
    closeMenu(true);
  };

  return (
    <header className="pointer-events-auto flex items-center">
      <div
        ref={menuContainerRef}
        className="hud-panel relative flex items-center gap-1 rounded-xl px-2 py-1.5"
      >
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={handleToggleMenu}
          onKeyDown={handleTriggerKeyDown}
          className="ui-btn flex min-h-8 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold tracking-tight hover:bg-[var(--surface-hover)]"
        >
          <span
            className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-text)]"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
              <rect x="3" y="6" width="18" height="12" rx="1.5" />
              <path d="M4 7l16 10M20 7L4 17" />
            </svg>
          </span>
          <span className="hidden sm:inline">StratMap</span>
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
        </button>

        <span className="h-5 w-px bg-[var(--border-strong)]" aria-hidden="true" />

        <input
          type="text"
          value={title}
          onBlur={() => {
            titleEditingRef.current = false;
          }}
          onChange={(e) => {
            if (!titleEditingRef.current) {
              titleEditingRef.current = true;
              beginDragHistory();
            }
            setTitle(e.target.value, false);
          }}
          aria-label="Battle map title"
          placeholder="Untitled Battle Plan"
          className="w-28 rounded-md bg-transparent px-1.5 py-1 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] focus:bg-[var(--surface-subtle)] xl:w-40"
        />

        <span
          className="hidden items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-medium text-[var(--text-muted)] lg:inline-flex"
          title="Changes are automatically cached locally in your browser"
        >
          {saveStatus === 'saving' && (
            <>
              <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden="true" />
              Saving
            </>
          )}
          {saveStatus === 'saved' && (
            <>
              <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
              Cached
            </>
          )}
          {saveStatus === 'error' && (
            <>
              <AlertCircle className="h-3 w-3 text-[var(--danger)]" aria-hidden="true" />
              Cache err
            </>
          )}
        </span>

        <span className="h-5 w-px bg-[var(--border-strong)]" aria-hidden="true" />

        <button
          type="button"
          onClick={() => {
            const next = toggleLightDarkTheme();
            announce(`Switched to ${next} theme`);
          }}
          aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="tool-btn px-2"
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.stratmap.json,application/json"
          className="hidden"
          onChange={handleOpenFile}
        />

        {menuOpen && (
          <div
            id={menuId}
            ref={menuRef}
            role="menu"
            aria-label="Map file menu"
            className="hud-panel absolute top-full left-0 z-30 mt-2 w-60 rounded-xl p-1.5 text-xs"
          >
            <button
              type="button"
              role="menuitem"
              onClick={handleNewMap}
              className={`ui-btn flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium ${
                confirmNew ? 'bg-red-700 text-white' : 'hover:bg-[var(--surface-hover)]'
              }`}
            >
              <FilePlus2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{confirmNew ? 'Click again to clear map' : 'New Battle Map'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => fileInputRef.current?.click()}
              className="ui-btn flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium hover:bg-[var(--surface-hover)]"
            >
              <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Open .stratmap.json…</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeMenu(false);
                onOpenPasteModal();
              }}
              className="ui-btn flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium hover:bg-[var(--surface-hover)]"
            >
              <ClipboardPaste className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Paste / AI JSON…</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handleCopyAiPrompt}
              className="ui-btn flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium hover:bg-[var(--surface-hover)]"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span>Copy AI Prompt</span>
            </button>

            <hr aria-hidden="true" className="my-1.5 border-[var(--border)]" />

            <button
              type="button"
              role="menuitem"
              onClick={handleSaveJson}
              className="ui-btn flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left font-medium hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Save .stratmap.json</span>
              </span>
              <span className="text-[10px] text-[var(--text-muted)]" aria-hidden="true">
                Ctrl+S
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={exporting}
              onClick={handleExportPng}
              className="ui-btn flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium hover:bg-[var(--surface-hover)] disabled:opacity-50"
            >
              <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{exporting ? 'Exporting PNG…' : 'Export PNG Image'}</span>
            </button>

            <hr aria-hidden="true" className="my-1.5 border-[var(--border)]" />

            <div className="px-2 py-1">
              <span className="mb-1.5 block text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Appearance
              </span>
              <div
                role="group"
                aria-label="Theme preference"
                className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1"
              >
                {THEME_OPTIONS.map(({ id, label, Icon }) => {
                  const selected = themePref === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => {
                        setThemePreference(id);
                        announce(`Theme set to ${label}`);
                      }}
                      className={`ui-btn flex min-h-8 flex-col items-center justify-center gap-0.5 rounded-md py-1 text-[10px] font-semibold ${
                        selected
                          ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
