import { useEffect, useId, useRef, useState } from 'react';
import { Check, ClipboardPaste, ExternalLink, Sparkles, X } from 'lucide-react';
import {
  buildAiPromptTemplate,
  STRATMAP_SCHEMA_RELATIVE_PATH,
} from '../core/aiSpec';
import { parseImportText, type ImportDocumentResult } from '../core/persistence';

interface PasteImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (result: ImportDocumentResult) => void;
  onNotice: (message: string) => void;
}

function isOutsideDialog(e: PointerEvent, dialog: HTMLDialogElement): boolean {
  const r = dialog.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}

export function PasteImportModal({
  open,
  onClose,
  onImported,
  onNotice,
}: Readonly<PasteImportModalProps>) {
  const titleId = useId();
  const textareaId = useId();

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [rawText, setRawText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const schemaHref = `${import.meta.env.BASE_URL}${STRATMAP_SCHEMA_RELATIVE_PATH}`;

  // Sync React open prop with native top-layer <dialog>.showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      textareaRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Native close event + progressive light-dismiss fallback when closedby="any" is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      setError(null);
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => {
        dialog.removeEventListener('close', handleClose);
      };
    }

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutsideDialog(e, dialog);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutsideDialog(e, dialog)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildAiPromptTemplate());
      setCopiedPrompt(true);
      onNotice('Copied AI battle map prompt to clipboard');
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      setError('Clipboard access was blocked by your browser. Copy directly from the schema link instead.');
    }
  };

  const handleImport = () => {
    try {
      const result = parseImportText(rawText);
      setRawText('');
      setError(null);
      onImported(result);
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse StratMap JSON.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="hud-panel flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl text-xs">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h1 id={titleId} className="text-sm font-bold tracking-tight">
              Import / Paste JSON
            </h1>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close import dialog"
            className="ui-btn inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="scroller flex-1 space-y-3 overflow-y-auto p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
            <p className="max-w-sm text-[11px] leading-relaxed text-[var(--text-muted)]">
              Want an AI (ChatGPT, Claude, Gemini) to generate a historical or fictional battle? Copy our ready-made prompt template, then paste its response below.
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="ui-btn inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)]"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy AI Prompt
                  </>
                )}
              </button>
              <a
                href={schemaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="ui-btn inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-hover)]"
              >
                <span>Schema</span>
                <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div>
            <label
              htmlFor={textareaId}
              className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
            >
              StratMap JSON (raw JSON or ```json block)
            </label>
            <textarea
              id={textareaId}
              ref={textareaRef}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && rawText.trim()) {
                  e.preventDefault();
                  handleImport();
                }
              }}
              rows={11}
              spellCheck={false}
              placeholder={`{\n  "title": "Battle of Waterloo (1815)",\n  "factions": [\n    { "id": "allies", "name": "Coalition", "color": "#2563eb", "affiliation": "friend" },\n    { "id": "france", "name": "France", "color": "#dc2626", "affiliation": "hostile" }\n  ],\n  "entities": [\n    { "kind": "unit", "factionId": "allies", "label": "Wellington", "position": [4.41, 50.68], "unitType": "infantry", "echelon": "army" }\n  ]\n}`}
              className="ui-input scroller w-full resize-y p-3 font-mono text-[11px] leading-relaxed"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] font-medium text-[var(--danger)]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3">
          <span className="text-[11px] text-[var(--text-muted)]">
            Coordinates must be <code className="font-mono">[longitude, latitude]</code>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="ui-btn min-h-8 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 font-semibold hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!rawText.trim()}
              onClick={handleImport}
              className="ui-btn min-h-8 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-semibold text-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Load Map
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
