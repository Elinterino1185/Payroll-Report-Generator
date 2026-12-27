import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

interface ReportZoomViewportProps {
  children: ReactNode;
  paperClassName?: string;
  paperMaxWidth?: number;
  disabled?: boolean;
}

const MIN_SCALE = 0.35;
const MAX_SCALE = 2.0;
const ZOOM_PRESETS = [0.75, 1.0, 1.25, 1.5];

export function ReportZoomViewport({
  children,
  paperClassName = '',
  paperMaxWidth,
  disabled = false,
}: ReportZoomViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const [fitMode, setFitMode] = useState(true);
  const [manualScale, setManualScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(0);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const measure = useCallback(() => {
    const containerEl = containerRef.current;
    const sheetEl = sheetRef.current;
    if (!containerEl || !sheetEl) return;

    const cWidth = Math.max(0, containerEl.clientWidth);
    const sWidth = Math.max(sheetEl.offsetWidth, sheetEl.scrollWidth);
    const sHeight = Math.max(sheetEl.offsetHeight, sheetEl.scrollHeight);

    setContainerWidth((prev) => (Math.abs(prev - cWidth) >= 1 ? cWidth : prev));
    setNaturalSize((prev) =>
      Math.abs(prev.width - sWidth) >= 1 || Math.abs(prev.height - sHeight) >= 1
        ? { width: sWidth, height: sHeight }
        : prev
    );
  }, []);

  useLayoutEffect(() => {
    if (disabled) return;
    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(() => {
      measure();
    });
    if (containerRef.current) observer.observe(containerRef.current);
    if (sheetRef.current) observer.observe(sheetRef.current);

    return () => observer.disconnect();
  }, [disabled, measure, children]);

  const rawFitScale =
    containerWidth > 0 && naturalSize.width > 0
      ? Math.min(1, (containerWidth - 2) / naturalSize.width)
      : 1;
  const fitScale = Math.max(MIN_SCALE, Math.min(1, rawFitScale));

  const effectiveScale = disabled
    ? 1
    : fitMode
    ? fitScale
    : Math.max(MIN_SCALE, Math.min(MAX_SCALE, manualScale));

  useEffect(() => {
    const containerEl = containerRef.current;
    if (disabled || !containerEl) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setFitMode(false);
      setManualScale((prev) => {
        const base = fitMode ? fitScale : prev;
        const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, base + delta));
        return Number(next.toFixed(2));
      });
    };
    containerEl.addEventListener('wheel', onWheel, { passive: false });
    return () => containerEl.removeEventListener('wheel', onWheel);
  }, [disabled, fitMode, fitScale]);

  const scaledWidth = naturalSize.width > 0 ? Math.ceil(naturalSize.width * effectiveScale) : 0;
  const scaledHeight = naturalSize.height > 0 ? Math.ceil(naturalSize.height * effectiveScale) : 0;
  const needsHorizontalScroll =
    !disabled && containerWidth > 0 && scaledWidth > containerWidth + 2;

  const handleZoomOut = () => {
    const next = Math.max(MIN_SCALE, Math.floor(effectiveScale * 10 - 0.01) / 10);
    setFitMode(false);
    setManualScale(Number(next.toFixed(2)));
  };

  const handleZoomIn = () => {
    const next = Math.min(MAX_SCALE, Math.ceil(effectiveScale * 10 + 0.01) / 10);
    setFitMode(false);
    setManualScale(Number(next.toFixed(2)));
  };

  const handleSelectFit = () => {
    setFitMode(true);
  };

  const handleSelectPreset = (scale: number) => {
    setFitMode(false);
    setManualScale(scale);
  };

  if (disabled) {
    return <div className={paperClassName}>{children}</div>;
  }

  const pct = Math.round(effectiveScale * 100);

  return (
    <div className="space-y-2.5">
      {/* Compact Fit-to-Screen & Zoom Controls */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-[var(--app-ink-secondary)]">
          <span className="font-medium text-[var(--app-ink)]">Page View</span>
          <span aria-hidden="true" className="text-[var(--app-ink-muted)]">
            ·
          </span>
          <span className="tabular-nums">
            {fitMode ? `Fit to screen (${pct}%)` : `Zoom ${pct}%`}
          </span>
          <span className="hidden sm:inline text-[var(--app-ink-muted)]">
            · Ctrl + Scroll to zoom
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSelectFit}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              fitMode
                ? 'border-teal-700 bg-teal-700 text-[#f3faf7] dark:border-teal-600 dark:bg-teal-600'
                : 'border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)]'
            }`}
            title="Fit full report width to screen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Fit Width
          </button>

          <div className="inline-flex items-center rounded-md border border-[var(--app-border)] bg-[var(--app-surface-muted)]">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={effectiveScale <= MIN_SCALE + 0.005}
              aria-label="Zoom out report"
              title="Zoom out"
              className="rounded-l-md px-2 py-1 text-[var(--app-ink-secondary)] transition-colors hover:bg-[var(--app-surface)] hover:text-[var(--app-ink)] disabled:opacity-40"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSelectPreset(1.0)}
              title="Reset zoom to 100%"
              className="min-w-[48px] border-x border-[var(--app-border)] px-2 py-1 text-center font-mono text-[11px] font-semibold text-[var(--app-ink)] tabular-nums hover:bg-[var(--app-surface)]"
            >
              {pct}%
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={effectiveScale >= MAX_SCALE - 0.005}
              aria-label="Zoom in report"
              title="Zoom in"
              className="rounded-r-md px-2 py-1 text-[var(--app-ink-secondary)] transition-colors hover:bg-[var(--app-surface)] hover:text-[var(--app-ink)] disabled:opacity-40"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden md:inline-flex items-center gap-1">
            {ZOOM_PRESETS.map((preset) => {
              const isPresetActive = !fitMode && Math.abs(effectiveScale - preset) < 0.015;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`rounded-md border px-2 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                    isPresetActive
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-[#8de0c4]'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)]'
                  }`}
                >
                  {Math.round(preset * 100)}%
                </button>
              );
            })}
          </div>

          {!fitMode && (
            <button
              type="button"
              onClick={handleSelectFit}
              aria-label="Reset to fit screen"
              title="Reset to Fit Width"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[11px] font-medium text-[var(--app-ink-secondary)] hover:border-teal-600/50 hover:text-[var(--app-ink)]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Responsive Fit-to-Screen + Zoomable Paper Stage */}
      <div
        ref={containerRef}
        className={`w-full ${
          needsHorizontalScroll ? 'overflow-x-auto pb-2' : 'overflow-x-hidden'
        } print:overflow-visible print:pb-0`}
      >
        <div
          className="report-zoom-frame mx-auto print:mx-0 print:w-full print:h-auto"
          style={
            scaledWidth > 0 && scaledHeight > 0
              ? { width: `${scaledWidth}px`, height: `${scaledHeight}px` }
              : undefined
          }
        >
          <div
            ref={sheetRef}
            className={`report-zoom-stage origin-top-left ${
              paperMaxWidth ? '' : 'w-max'
            } print:w-full ${paperClassName}`}
            style={{
              ...(paperMaxWidth
                ? { width: `${paperMaxWidth}px` }
                : containerWidth > 0
                ? { minWidth: `${containerWidth}px` }
                : { minWidth: '100%' }),
              transform: `scale(${effectiveScale})`,
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
