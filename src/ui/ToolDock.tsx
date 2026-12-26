import { useEffect, useRef } from 'react';
import {
  MousePointer2,
  Shield,
  MoveUpRight,
  Waypoints,
  Pentagon,
  Type,
  Undo2,
  Redo2,
} from 'lucide-react';
import type { ToolId } from '../core/types';
import { useStratStore } from './useStratStore';

const TOOLS: {
  id: ToolId;
  label: string;
  shortLabel: string;
  shortcut: string;
  Icon: typeof MousePointer2;
}[] = [
  { id: 'select', label: 'Select / Edit', shortLabel: 'Select', shortcut: 'V', Icon: MousePointer2 },
  { id: 'unit', label: 'Place Unit', shortLabel: 'Unit', shortcut: 'U', Icon: Shield },
  { id: 'arrow', label: 'Attack Arrow', shortLabel: 'Arrow', shortcut: 'A', Icon: MoveUpRight },
  { id: 'frontline', label: 'Frontline', shortLabel: 'Frontline', shortcut: 'F', Icon: Waypoints },
  { id: 'zone', label: 'Control Zone', shortLabel: 'Zone', shortcut: 'Z', Icon: Pentagon },
  { id: 'text', label: 'Text Label', shortLabel: 'Text', shortcut: 'T', Icon: Type },
];

export function ToolDock() {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const activeTool = useStratStore((s) => s.activeTool);
  const setActiveTool = useStratStore((s) => s.setActiveTool);
  const canUndo = useStratStore((s) => s.past.length > 0);
  const canRedo = useStratStore((s) => s.future.length > 0);
  const undo = useStratStore((s) => s.undo);
  const redo = useStratStore((s) => s.redo);

  // Roving-tabindex fallback ONLY when native HTML focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = () => [
      ...bar.querySelectorAll<HTMLButtonElement>('button[type="button"]'),
    ];

    const items = getItems();
    for (const [idx, btn] of items.entries()) {
      btn.tabIndex = idx === 0 ? 0 : -1;
    }

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      const list = getItems();
      if (target && list.includes(target as HTMLButtonElement)) {
        for (const btn of list) {
          btn.tabIndex = btn === target ? 0 : -1;
        }
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const list = getItems();
      const idx = list.indexOf(document.activeElement as HTMLButtonElement);
      if (idx < 0) return;

      const rtl = getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;
      if (event.key === 'ArrowRight') nextIdx = (idx + (rtl ? -1 : 1) + list.length) % list.length;
      else if (event.key === 'ArrowLeft')
        nextIdx = (idx + (rtl ? 1 : -1) + list.length) % list.length;
      else if (event.key === 'Home') nextIdx = 0;
      else if (event.key === 'End') nextIdx = list.length - 1;

      if (nextIdx !== null) {
        event.preventDefault();
        list[nextIdx].focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="Battle map drawing tools"
      aria-controls="stratmap-canvas"
      {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
      className="hud-panel scroller pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl px-1.5 py-1.5"
    >
      <div role="group" aria-label="Drawing modes" className="flex shrink-0 items-center gap-1">
        {TOOLS.map(({ id, label, shortLabel, shortcut, Icon }) => {
          const pressed = activeTool === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={pressed}
              aria-label={`${label} (${shortcut})`}
              title={`${label} (${shortcut})`}
              onClick={() => setActiveTool(id)}
              className="tool-btn px-2 text-xs font-medium 2xl:px-2.5"
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden 2xl:inline">{shortLabel}</span>
            </button>
          );
        })}
      </div>

      <hr aria-orientation="vertical" className="toolbar-sep" />

      <div role="group" aria-label="History actions" className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label="Undo (Ctrl+Z)"
          title="Undo (Ctrl+Z)"
          aria-disabled={!canUndo}
          onClick={() => {
            if (canUndo) undo();
          }}
          className="tool-btn px-2"
        >
          <Undo2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Redo (Ctrl+Y)"
          title="Redo (Ctrl+Y)"
          aria-disabled={!canRedo}
          onClick={() => {
            if (canRedo) redo();
          }}
          className="tool-btn px-2"
        >
          <Redo2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
