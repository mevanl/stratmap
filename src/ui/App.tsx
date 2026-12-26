import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { MapController } from '../core/mapController';
import {
  downloadDocumentFile,
  formatImportSummary,
  type ImportDocumentResult,
} from '../core/persistence';
import { stratMapStore } from '../core/store';
import type { ToolId } from '../core/types';
import { BasemapSwitcher } from './BasemapSwitcher';
import { DrawingHint } from './DrawingHint';
import { MapCanvas } from './MapCanvas';
import { PasteImportModal } from './PasteImportModal';
import { RightPanel } from './RightPanel';
import { ToolDock } from './ToolDock';
import { TopBar } from './TopBar';
import { useStratStore } from './useStratStore';

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'number',
]);

const TOOL_SHORTCUTS: Record<string, ToolId> = {
  v: 'select',
  u: 'unit',
  a: 'arrow',
  f: 'frontline',
  z: 'zone',
  t: 'text',
};

function isTextEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA') return true;
  if (target instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has(target.type);
  }
  return false;
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('button, a, select, [role="button"], [role="menuitem"], [role="menuitemradio"]')
  );
}

function handleEscapeKey(): void {
  const state = stratMapStore.getState();
  if (state.draftPoints.length > 0) {
    state.clearDraft();
  } else if (state.activeTool !== 'select') {
    state.setActiveTool('select');
  } else if (state.selectedEntityId) {
    state.selectEntity(null);
  }
}

function handleModifierShortcut(e: KeyboardEvent): boolean {
  const key = e.key.toLowerCase();
  if (key === 's') {
    e.preventDefault();
    if (!e.repeat) {
      downloadDocumentFile(stratMapStore.getState().doc);
      stratMapStore.getState().announce('Saved battle map file');
    }
    return true;
  }

  if (isTextEditableTarget(e.target)) return false;

  if (key === 'z') {
    e.preventDefault();
    if (e.shiftKey) stratMapStore.getState().redo();
    else stratMapStore.getState().undo();
    return true;
  }

  if (key === 'y') {
    e.preventDefault();
    stratMapStore.getState().redo();
    return true;
  }

  return false;
}

function handleGlobalKeyDown(
  e: KeyboardEvent,
  controller: MapController | null
): void {
  if (e.isComposing) return;
  if (document.querySelector('dialog:modal')) return;

  const mod = e.ctrlKey || e.metaKey;
  if (mod && handleModifierShortcut(e)) return;
  if (isTextEditableTarget(e.target)) return;

  const state = stratMapStore.getState();

  if (e.key === 'Escape') {
    handleEscapeKey();
    return;
  }

  // Never hijack Enter while a button, link, or menu item has keyboard focus
  if (e.key === 'Enter' && state.draftPoints.length > 0 && !isInteractiveControl(e.target)) {
    e.preventDefault();
    controller?.finishActiveDraft();
    return;
  }

  if (e.key === 'Backspace' && state.draftPoints.length > 0 && !isInteractiveControl(e.target)) {
    e.preventDefault();
    state.popDraftPoint();
    return;
  }

  if (
    (e.key === 'Delete' || e.key === 'Backspace') &&
    state.selectedEntityId &&
    !isInteractiveControl(e.target)
  ) {
    e.preventDefault();
    state.deleteEntity(state.selectedEntityId);
    return;
  }

  if (mod || e.altKey || e.repeat) return;

  const nextTool = TOOL_SHORTCUTS[e.key.toLowerCase()];
  if (nextTool) {
    state.setActiveTool(nextTool);
  }
}

export function App() {
  const controllerRef = useRef<MapController | null>(null);
  const announcement = useStratStore((s) => s.announcement);
  const announcementNonce = useStratStore((s) => s.announcementNonce);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  // Collapse side panel by default on phones/narrow tablets so the map & toolbar stay unobstructed
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(
    () => typeof globalThis.innerWidth === 'number' && globalThis.innerWidth < 768
  );

  const handleControllerReady = useCallback((controller: MapController | null) => {
    controllerRef.current = controller;
  }, []);

  useEffect(() => {
    stratMapStore
      .getState()
      .hydrateFromCache()
      .catch((err) => {
        console.warn('[StratMap] Hydration failed:', err);
      });
  }, []);

  useEffect(() => {
    if (!errorBanner) return;
    const t = setTimeout(() => setErrorBanner(null), 5500);
    return () => clearTimeout(t);
  }, [errorBanner]);

  useEffect(() => {
    if (!noticeBanner) return;
    const t = setTimeout(() => setNoticeBanner(null), 5000);
    return () => clearTimeout(t);
  }, [noticeBanner]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => handleGlobalKeyDown(e, controllerRef.current);
    globalThis.addEventListener('keydown', onKeyDown);
    return () => globalThis.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleExportPng = useCallback(async () => {
    if (!controllerRef.current) return;
    await controllerRef.current.exportPng(stratMapStore.getState().doc.title);
  }, []);

  const handleFinishDraft = useCallback(() => {
    controllerRef.current?.finishActiveDraft();
  }, []);

  const handleFocusEntity = useCallback((id: string) => {
    controllerRef.current?.flyToEntity(id);
  }, []);

  const handleImported = useCallback((result: ImportDocumentResult) => {
    const summary = formatImportSummary(result);
    stratMapStore
      .getState()
      .loadDocument(result.doc, summary, { fitToEntities: result.shouldFitCamera });
    setNoticeBanner(summary);
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Top HUD bar (banner + toolbar) with flexbox non-overlap guarantee */}
      <div
        className={`pointer-events-none fixed top-3 left-3 z-20 flex flex-wrap items-start gap-2 ${
          rightPanelCollapsed ? 'right-24' : 'right-3 md:right-[20.5rem]'
        }`}
      >
        <TopBar
          onExportPng={handleExportPng}
          onOpenPasteModal={() => setPasteModalOpen(true)}
          onNotice={setNoticeBanner}
          onError={setErrorBanner}
        />
        <div className="flex max-w-full flex-1 justify-start lg:justify-center">
          <ToolDock />
        </div>
      </div>

      <main className="relative h-full w-full overflow-hidden">
        <MapCanvas onControllerReady={handleControllerReady} />
        <BasemapSwitcher />
        <DrawingHint onFinishDraft={handleFinishDraft} />
      </main>

      <RightPanel
        collapsed={rightPanelCollapsed}
        onCollapsedChange={setRightPanelCollapsed}
        onFocusEntity={handleFocusEntity}
      />

      <PasteImportModal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        onImported={handleImported}
        onNotice={setNoticeBanner}
      />

      {noticeBanner && !errorBanner && (
        <div className="hud-panel fixed inset-x-3 bottom-16 z-30 mx-auto flex w-fit max-w-lg items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium">
          <span>{noticeBanner}</span>
          <button
            type="button"
            onClick={() => setNoticeBanner(null)}
            aria-label="Dismiss notification"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="fixed inset-x-3 bottom-16 z-30 mx-auto flex w-fit max-w-md items-center gap-2 rounded-xl border border-red-500/40 bg-red-950/92 px-3.5 py-2 text-xs font-medium text-red-100 shadow-lg backdrop-blur-md"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-red-200 hover:bg-red-800/60"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Accessible status live region; alternating invisible suffix forces repeat announcements */}
      <output aria-live="polite" className="sr-only">
        {announcement}
        {announcementNonce % 2 === 1 ? '\u200B' : ''}
      </output>
    </div>
  );
}
