import { useState, type SyntheticEvent } from 'react';
import { formatCurrency, maskCurrency } from '../data/seed';

export interface ChartSegment {
  id?: string;
  label: string;
  fullLabel?: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  segments: ChartSegment[];
  totalLabel?: string;
  size?: number;
  privacyMode?: boolean;
  showLegend?: boolean;
  segmentActionLabel?: string;
  onSegmentAction?: (segment: ChartSegment, event: SyntheticEvent) => void;
}

export function DonutChart({
  segments,
  totalLabel = 'Total',
  size = 176,
  privacyMode = false,
  showLegend = true,
  segmentActionLabel = 'Show all',
  onSegmentAction,
}: DonutChartProps) {
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const strokeWidth = 24;
  const radius = (size - strokeWidth - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const cx = size / 2;
  const cy = size / 2;

  const activeSeg =
    selectedLabel !== null
      ? segments.find((s) => s.label === selectedLabel && s.value > 0) ?? null
      : null;

  const toggleSelect = (label: string) => {
    setSelectedLabel((prev) => (prev === label ? null : label));
  };

  let cumulative = 0;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90 select-none outline-none focus:outline-none"
          style={{ outline: 'none', WebkitTapHighlightColor: 'transparent' }}
        >
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-200 dark:text-slate-800"
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.value <= 0) return null;
              const pct = seg.value / total;
              const dashLength = pct * circumference;
              const dashOffset = -cumulative * circumference;
              cumulative += pct;
              const isSelected = activeSeg?.label === seg.label;
              const isDimmed = activeSeg !== null && !isSelected;

              return (
                <circle
                  key={seg.label}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isSelected ? strokeWidth + 5 : strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  className="outline-none focus:outline-none focus-visible:outline-none"
                  style={{
                    pointerEvents: 'visibleStroke',
                    cursor: 'pointer',
                    outline: 'none',
                    WebkitTapHighlightColor: 'transparent',
                    opacity: isDimmed ? 0.35 : 1,
                    transition: 'opacity 150ms ease, stroke-width 150ms ease',
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    toggleSelect(seg.label);
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={
                    privacyMode
                      ? `${seg.fullLabel ?? seg.label}: ${maskCurrency(seg.value)} (${(pct * 100).toFixed(1)}%)`
                      : `${seg.fullLabel ?? seg.label}: Rs ${formatCurrency(seg.value)} (${(pct * 100).toFixed(1)}%)`
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleSelect(seg.label);
                    }
                  }}
                />
              );
            })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          {activeSeg ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <span
                  className="h-2 w-2 rounded-xs shrink-0"
                  style={{ backgroundColor: activeSeg.color }}
                />
                <span className="truncate max-w-[90px]">{activeSeg.label}</span>
              </span>
              <span className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {`${total > 0 ? ((activeSeg.value / total) * 100).toFixed(1) : '0.0'}%`}
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                {privacyMode ? maskCurrency(activeSeg.value) : `Rs ${formatCurrency(activeSeg.value)}`}
              </span>
            </>
          ) : (
            <>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {totalLabel}
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {privacyMode ? maskCurrency(total) : `Rs ${formatCurrency(total)}`}
              </span>
            </>
          )}
        </div>
      </div>

      {activeSeg ? (
        <div className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 px-3 py-2.5 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: activeSeg.color }}
              />
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeSeg.fullLabel ?? activeSeg.label}
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                if (onSegmentAction) {
                  onSegmentAction(activeSeg, e);
                } else {
                  setSelectedLabel(null);
                }
              }}
              className="text-[11px] font-semibold hover:underline shrink-0 cursor-pointer"
              style={onSegmentAction ? { color: activeSeg.color } : undefined}
            >
              {onSegmentAction ? (
                <span>{segmentActionLabel}</span>
              ) : (
                <span className="text-lime-700 dark:text-lime-300">Show all</span>
              )}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
            <span>Contribution</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {privacyMode
                ? `${maskCurrency(activeSeg.value)} (${total > 0 ? ((activeSeg.value / total) * 100).toFixed(1) : '0.0'}%)`
                : `Rs ${formatCurrency(activeSeg.value)} (${total > 0 ? ((activeSeg.value / total) * 100).toFixed(1) : '0.0'}%)`}
            </span>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {showLegend
            ? 'Tap any slice or item below to inspect contribution'
            : 'Tap any slice to inspect contribution'}
        </p>
      )}

      {showLegend && (
        <div className="w-full space-y-1">
          {segments.map((seg) => {
            const pct = total > 0 ? ((seg.value / total) * 100).toFixed(1) : '0.0';
            const isSelected = activeSeg?.label === seg.label;
            return (
              <button
                key={seg.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleSelect(seg.label);
                }}
                style={{ WebkitTapHighlightColor: 'transparent' }}
                className={`w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors text-left outline-none focus:outline-none focus-visible:outline-none ${
                  isSelected
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="truncate font-medium">{seg.fullLabel ?? seg.label}</span>
                </div>
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                  {privacyMode
                    ? `${maskCurrency(seg.value)} · ${pct}%`
                    : `Rs ${formatCurrency(seg.value)} · ${pct}%`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface HorizontalBarChartProps {
  items: { label: string; value: number; color?: string }[];
  maxValue?: number;
  privacyMode?: boolean;
  formatValue?: (val: number) => string;
}

export function HorizontalBarChart({
  items,
  maxValue,
  privacyMode = false,
  formatValue = (val) => `Rs ${formatCurrency(val)}`,
}: HorizontalBarChartProps) {
  const max = Math.max(1, maxValue ?? 0, ...items.map((i) => i.value));

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.min(100, Math.max(0, (item.value / max) * 100));
        return (
          <div key={item.label} className="grid grid-cols-[56px_1fr_auto] items-center gap-3 text-xs">
            <span className="font-mono font-medium text-slate-700 dark:text-slate-300 truncate">
              {item.label}
            </span>
            <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-sm transition-all duration-200"
                style={{
                  width: `${pct}%`,
                  backgroundColor: item.color || '#a3e635',
                }}
              />
            </div>
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 text-right min-w-[68px]">
              {privacyMode ? maskCurrency(item.value) : formatValue(item.value)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
