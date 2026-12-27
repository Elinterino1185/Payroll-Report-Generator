import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileText,
  GripHorizontal,
  Loader2,
  Maximize2,
  Minimize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  decodeSafeDtrSourceFile,
  sanitizeDtrFileName,
} from '../../utils/dtrFileStore';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  import.meta.url
).href;

interface ActualDtrPreviewModalProps {
  open: boolean;
  employeeName: string;
  periodLabel: string;
  fileName?: string;
  dataUrl?: string;
  onClose: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.25;
const ZOOM_STEP = 0.15;

export function ActualDtrPreviewModal({
  open,
  employeeName,
  periodLabel,
  fileName,
  dataUrl,
  onClose,
}: ActualDtrPreviewModalProps) {
  const [zoom, setZoom] = useState(1);
  const [isMaximized, setIsMaximized] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [containerWidth, setContainerWidth] = useState(680);

  const panelRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const pagesContainerRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const decoded = useMemo(() => {
    if (!open || !dataUrl) return null;
    return decodeSafeDtrSourceFile(dataUrl);
  }, [open, dataUrl]);

  const safeDownloadName = useMemo(() => {
    const ext = decoded?.mimeType === 'image/png'
      ? '.png'
      : decoded?.mimeType === 'image/jpeg'
      ? '.jpg'
      : decoded?.mimeType === 'image/webp'
      ? '.webp'
      : '.pdf';
    return sanitizeDtrFileName(fileName, `${employeeName || 'Actual_DTR'}${ext}`);
  }, [decoded?.mimeType, fileName, employeeName]);

  const blobUrl = useMemo(() => {
    if (!decoded) return null;
    try {
      const blob = new Blob([decoded.bytes.slice().buffer], {
        type: decoded.mimeType,
      });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }, [decoded]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  // Set default floating position when opened
  useEffect(() => {
    if (!open) {
      setIsMaximized(false);
      setZoom(1);
      setPosition(null);
      setRenderError(null);
      setPageCount(0);
      return;
    }
    const width = Math.min(760, Math.max(360, window.innerWidth - 32));
    const height = Math.min(Math.round(window.innerHeight * 0.84), 860);
    setPosition({
      x: Math.max(16, Math.round(window.innerWidth - width - 24)),
      y: Math.max(16, Math.round((window.innerHeight - height) / 2)),
    });
  }, [open]);

  // Escape closes the floating preview window
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  // Keep floating box inside viewport on window resize
  useEffect(() => {
    if (!open || isMaximized) return;
    const handleResize = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      setPosition((prev) => {
        if (!prev) return prev;
        return {
          x: Math.min(Math.max(8, prev.x), Math.max(8, window.innerWidth - rect.width - 8)),
          y: Math.min(Math.max(8, prev.y), Math.max(8, window.innerHeight - rect.height - 8)),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [open, isMaximized]);

  // Track scrollable viewport width for crisp fit-to-width PDF scaling
  useEffect(() => {
    if (!open) return;
    const el = scrollAreaRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = Math.max(280, Math.floor(el.clientWidth - 32));
      setContainerWidth((prev) => (Math.abs(prev - next) >= 12 ? next : prev));
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, isMaximized]);

  // Render PDF pages onto DPR-scaled canvases (works reliably in Electron & iframes)
  useEffect(() => {
    const host = pagesContainerRef.current;
    if (host) {
      host.innerHTML = '';
    }
    if (!open || !decoded || !decoded.isPdf || !host) {
      setIsLoading(false);
      if (open && dataUrl && !decoded) {
        setRenderError('The saved DTR file could not be read. Try re-uploading the actual DTR.');
      } else {
        setRenderError(null);
      }
      if (!decoded?.isPdf) {
        setPageCount(decoded ? 1 : 0);
      }
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setRenderError(null);
    setPageCount(0);

    const loadingTask = pdfjsLib.getDocument({
      data: decoded.bytes.slice(),
    });

    (async () => {
      try {
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setPageCount(pdf.numPages);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
          const page = await pdf.getPage(pageNum);
          if (cancelled) {
            page.cleanup();
            break;
          }

          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = containerWidth / Math.max(baseViewport.width, 1);
          const displayScale = Math.max(0.3, fitScale * zoom);
          const viewport = page.getViewport({ scale: displayScale });

          const wrapper = document.createElement('div');
          wrapper.className =
            'relative mx-auto overflow-hidden rounded border border-[var(--app-border)] bg-white shadow-sm';
          wrapper.style.width = `${Math.floor(viewport.width)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
          canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.style.display = 'block';

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            page.cleanup();
            continue;
          }
          ctx.scale(dpr, dpr);

          wrapper.appendChild(canvas);

          if (pdf.numPages > 1) {
            const pageLabel = document.createElement('div');
            pageLabel.textContent = `Page ${pageNum} of ${pdf.numPages}`;
            pageLabel.className =
              'border-t border-slate-200 bg-slate-50 px-2.5 py-1 text-right font-mono text-[10px] text-slate-500';
            wrapper.appendChild(pageLabel);
          }

          host.appendChild(wrapper);

          await page.render({
            canvas,
            canvasContext: ctx,
            viewport,
          }).promise;
          page.cleanup();
        }

        await pdf.cleanup();
        await loadingTask.destroy();
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error
              ? `Could not display PDF preview (${err.message}). Use Download to open the file.`
              : 'Could not display PDF preview. Use Download to open the file.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      void loadingTask.destroy().catch(() => {});
    };
  }, [open, decoded, dataUrl, zoom, containerWidth]);

  if (!open) return null;

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isMaximized) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const panel = panelRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !panel) return;
    const rect = panel.getBoundingClientRect();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const nextX = Math.min(
      Math.max(8, drag.originX + dx),
      Math.max(8, window.innerWidth - rect.width - 8)
    );
    const nextY = Math.min(
      Math.max(8, drag.originY + dy),
      Math.max(8, window.innerHeight - rect.height - 8)
    );
    setPosition({ x: nextX, y: nextY });
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleDownload = () => {
    if (!blobUrl) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = safeDownloadName;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const floatingStyle = isMaximized
    ? undefined
    : {
        left: `${position?.x ?? 24}px`,
        top: `${position?.y ?? 48}px`,
        width: 'min(760px, calc(100vw - 32px))',
        height: 'min(84vh, 860px)',
      };

  return (
    <>
      {isMaximized && (
        <div
          className="no-print fixed inset-0 z-[70] bg-slate-950/45 backdrop-blur-[1px]"
          onClick={onClose}
        />
      )}

      <div
        ref={panelRef}
        role="dialog"
        aria-modal={isMaximized ? 'true' : 'false'}
        aria-label={`Actual DTR preview for ${employeeName}`}
        style={floatingStyle}
        className={`no-print fixed z-[75] flex flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl ${
          isMaximized ? 'inset-4 sm:inset-6' : ''
        }`}
      >
        {/* Title / Drag Header */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          className={`flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-2.5 select-none ${
            isMaximized ? '' : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {!isMaximized && (
              <GripHorizontal className="h-4 w-4 shrink-0 text-[var(--app-ink-muted)]" />
            )}
            <FileText className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--app-ink)]">
                {employeeName}
                <span className="ml-2 font-normal text-[var(--app-ink-muted)]">
                  · {periodLabel}
                </span>
              </div>
              <div className="truncate text-[10.5px] text-[var(--app-ink-secondary)]">
                {fileName || 'Actual DTR Document'}
                {pageCount > 1 ? ` · ${pageCount} pages` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface)]">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
                disabled={zoom <= MIN_ZOOM}
                title="Zoom out"
                aria-label="Zoom out"
                className="p-1 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="Reset zoom to fit width"
                className="border-x border-[var(--app-border)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--app-ink)] tabular-nums hover:bg-[var(--app-surface-muted)]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
                disabled={zoom >= MAX_ZOOM}
                title="Zoom in"
                aria-label="Zoom in"
                className="p-1 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)] disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            {blobUrl && (
              <button
                type="button"
                onClick={handleDownload}
                title="Download actual DTR file"
                className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Download</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsMaximized((prev) => !prev)}
              title={isMaximized ? 'Restore floating window' : 'Maximize preview'}
              aria-label={isMaximized ? 'Restore floating window' : 'Maximize preview'}
              className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] p-1 text-[var(--app-ink-secondary)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-ink)]"
            >
              {isMaximized ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Close preview (Esc)"
              aria-label="Close actual DTR preview"
              className="rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] p-1 text-[var(--app-ink-secondary)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/45 dark:hover:text-rose-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Document Viewport */}
        <div
          ref={scrollAreaRef}
          className="relative flex-1 overflow-auto bg-slate-200/70 p-4 dark:bg-slate-900/70"
        >
          {!dataUrl ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--app-ink-secondary)]">
              <FileText className="h-8 w-8 text-[var(--app-ink-muted)]" />
              <div className="font-semibold text-[var(--app-ink)]">
                No actual DTR file uploaded
              </div>
              <div className="max-w-xs text-[11px] text-[var(--app-ink-muted)]">
                Upload a PDF or image DTR for {employeeName} ({periodLabel}) to view it here.
              </div>
            </div>
          ) : renderError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-xs">
              <AlertCircle className="h-8 w-8 text-rose-600 dark:text-rose-400" />
              <div className="max-w-sm text-[var(--app-ink-secondary)]">{renderError}</div>
              {blobUrl && (
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download File
                </button>
              )}
            </div>
          ) : decoded && !decoded.isPdf && blobUrl ? (
            <div className="flex justify-center">
              <img
                src={blobUrl}
                alt={`Actual DTR for ${employeeName}`}
                style={{
                  width: `${Math.floor(containerWidth * zoom)}px`,
                  maxWidth: 'none',
                }}
                className="rounded border border-[var(--app-border)] bg-white shadow-sm"
              />
            </div>
          ) : (
            <>
              {isLoading && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-200/75 text-xs text-[var(--app-ink-secondary)] dark:bg-slate-900/75">
                  <Loader2 className="h-5 w-5 animate-spin text-teal-700 dark:text-teal-300" />
                  <span>Loading DTR preview...</span>
                </div>
              )}
              <div ref={pagesContainerRef} className="flex flex-col gap-4" />
            </>
          )}
        </div>

        {/* Subtle Footer Hint */}
        {!isMaximized && (
          <div className="flex items-center justify-between border-t border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-1.5 text-[10.5px] text-[var(--app-ink-muted)]">
            <span>Drag title bar to reposition beside the worksheet</span>
            <span>Esc to close</span>
          </div>
        )}
      </div>
    </>
  );
}
