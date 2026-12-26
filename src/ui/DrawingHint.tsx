import { Check, CornerUpLeft, X } from 'lucide-react';
import type { ToolId } from '../core/types';
import { useStratStore } from './useStratStore';

interface DrawingHintProps {
  onFinishDraft: () => void;
}

function getDrawingPrompt(activeTool: ToolId, pointCount: number, minPoints: number): string {
  if (activeTool === 'unit') {
    return 'Click anywhere on the map to place a unit • Esc when done';
  }
  if (activeTool === 'text') {
    return 'Click anywhere on the map to drop a label • Esc to cancel';
  }
  if (pointCount === 0) {
    return `Click on the map to start drawing a ${activeTool}`;
  }
  if (pointCount < minPoints) {
    const needed = minPoints - pointCount;
    return `Click to place ${needed} more point${needed > 1 ? 's' : ''}`;
  }
  return `${pointCount} points • Click to continue, double-click or press Enter to finish`;
}

export function DrawingHint({ onFinishDraft }: Readonly<DrawingHintProps>) {
  const activeTool = useStratStore((s) => s.activeTool);
  const draftPoints = useStratStore((s) => s.draftPoints);
  const popDraftPoint = useStratStore((s) => s.popDraftPoint);
  const clearDraft = useStratStore((s) => s.clearDraft);
  const setActiveTool = useStratStore((s) => s.setActiveTool);

  if (activeTool === 'select') return null;

  const isMultiPoint =
    activeTool === 'arrow' || activeTool === 'frontline' || activeTool === 'zone';
  const minPoints = activeTool === 'zone' ? 3 : 2;
  const canFinish = isMultiPoint && draftPoints.length >= minPoints;
  const prompt = getDrawingPrompt(activeTool, draftPoints.length, minPoints);

  return (
    <div className="pointer-events-none fixed right-3 bottom-16 left-3 z-20 flex justify-center md:bottom-4">
      <output
        aria-live="polite"
        className="hud-panel pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl px-3.5 py-1.5 text-xs font-medium"
      >
        <span className="text-center">{prompt}</span>

        {isMultiPoint && draftPoints.length > 0 && (
          <div className="flex items-center gap-1 border-l border-[var(--border-strong)] pl-2">
            <button
              type="button"
              onClick={popDraftPoint}
              title="Remove last point (Backspace)"
              className="ui-btn inline-flex min-h-7 items-center gap-1 rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-hover)]"
            >
              <CornerUpLeft className="h-3 w-3" aria-hidden="true" />
              Back
            </button>
            {canFinish && (
              <button
                type="button"
                onClick={onFinishDraft}
                title="Finish shape (Enter)"
                className="ui-btn inline-flex min-h-7 items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-text)]"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                Finish
              </button>
            )}
            <button
              type="button"
              onClick={clearDraft}
              title="Cancel drawing (Esc)"
              aria-label="Cancel drawing"
              className="ui-btn inline-flex min-h-7 min-w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {!isMultiPoint && (
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            className="ui-btn min-h-7 rounded-full bg-[var(--surface-subtle)] px-3 py-1 text-[11px] font-semibold hover:bg-[var(--surface-hover)]"
          >
            Done
          </button>
        )}
      </output>
    </div>
  );
}
