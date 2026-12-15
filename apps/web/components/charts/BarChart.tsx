"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { niceTicks } from "./scale";

export interface BarDatum {
  /** Short x-axis label (thinned when crowded). */
  label: string;
  /** Tooltip heading, e.g. "Jun 2 to Jun 8". */
  title: string;
  value: number;
}

interface Props {
  data: BarDatum[];
  /** Compact value for the y axis ("$40k"). */
  formatAxis: (n: number) => string;
  /** Exact value for the tooltip and the screen reader table ("$40,250"). */
  formatValue: (n: number) => string;
  /** What the series is called, for the tooltip row and the aria summary ("Won revenue"). */
  seriesLabel: string;
  /** Whole-number axis (counts). */
  integer?: boolean;
  height?: number;
}

const M = { top: 8, right: 8, bottom: 22, left: 40 };
const BAR = "#6366f1"; // indigo-500
const BAR_ACTIVE = "#4338ca"; // indigo-700
const GRID = "#e2e8f0"; // slate-200
const AXIS_TEXT = "#64748b"; // slate-500
const TIP_W = 148;

/** Rounded top corners only, anchored flat on the baseline. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(3, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Hand-written SVG column chart. One series, one value axis from zero, few gridlines, thinned x labels.
 * Hover or arrow keys (when focused) show the exact value; a visually hidden table lists every bucket.
 */
export function BarChart({ data, formatAxis, formatValue, seriesLabel, integer, height = 208 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const tableId = useId();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = data.length;
  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const { max, ticks } = niceTicks(Math.max(0, ...data.map((d) => d.value)), 3, integer);
  const band = n ? innerW / n : 0;
  const barW = Math.max(2, Math.min(band * 0.68, 36));
  const y = (v: number) => M.top + innerH - (v / max) * innerH;
  const cx = (i: number) => M.left + band * i + band / 2;

  // Show every k-th label so neighbours keep ~14px of air
  const labelW = Math.max(...data.map((d) => d.label.length), 1) * 6 + 14;
  const every = Math.max(1, Math.ceil(labelW / Math.max(band, 1)));

  const cur = active !== null && active < n ? active : null;
  const d = cur !== null ? data[cur] : null;
  const tipLeft = cur !== null ? Math.min(Math.max(cx(cur), TIP_W / 2 + 2), width - TIP_W / 2 - 2) : 0;
  const tipTop = cur !== null ? Math.max(0, y(data[cur].value) - 54) : 0;

  function onKey(e: KeyboardEvent) {
    const last = n - 1;
    const next = e.key === "ArrowRight" ? Math.min(last, (cur ?? -1) + 1) : e.key === "ArrowLeft" ? Math.max(0, (cur ?? n) - 1)
      : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (next === null) return;
    e.preventDefault();
    setActive(next);
  }

  return (
    <div
      ref={wrapRef}
      className="relative select-none rounded outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60"
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${seriesLabel} chart, ${n} ${n === 1 ? "bar" : "bars"}. Use the left and right arrow keys to read each one.`}
      aria-describedby={tableId}
      onKeyDown={onKey}
      onFocus={() => { setFocused(true); setActive((a) => a ?? 0); }}
      onBlur={() => { setFocused(false); setActive(null); }}
      onMouseLeave={() => !focused && setActive(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true" className="block tabular-nums">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={M.left - 6} y={y(t)} textAnchor="end" dominantBaseline="central" fontSize={11} fill={AXIS_TEXT}>{formatAxis(t)}</text>
            </g>
          ))}
          {data.map((p, i) => {
            const h = Math.max(0, innerH - (y(p.value) - M.top));
            return (
              <g key={i}>
                {h > 0 && <path d={barPath(cx(i) - barW / 2, y(p.value), barW, h)} fill={cur === i ? BAR_ACTIVE : BAR} />}
                {i % every === 0 && (
                  <text x={cx(i)} y={height - 6} textAnchor="middle" fontSize={11} fill={AXIS_TEXT}>{p.label}</text>
                )}
                {/* Full-height hit target, wider than the bar */}
                <rect
                  x={M.left + band * i} y={M.top} width={band} height={innerH}
                  fill="transparent" onMouseEnter={() => setActive(i)} onMouseMove={() => cur !== i && setActive(i)}
                />
              </g>
            );
          })}
        </svg>
      )}

      {d && (
        <div
          className="pointer-events-none absolute z-10 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-menu"
          style={{ left: tipLeft, top: tipTop, width: TIP_W, transform: "translateX(-50%)" }}
        >
          <p className="text-slate-500">{d.title}</p>
          <p className="mt-0.5 flex items-baseline justify-between gap-2 tabular-nums">
            <span className="text-slate-600">{seriesLabel}</span>
            <span className="font-semibold text-slate-900">{formatValue(d.value)}</span>
          </p>
        </div>
      )}

      <div className="sr-only" aria-live="polite">{d ? `${d.title}: ${formatValue(d.value)}` : ""}</div>
      <table id={tableId} className="sr-only">
        <caption>{seriesLabel} by period</caption>
        <thead><tr><th>Period</th><th>{seriesLabel}</th></tr></thead>
        <tbody>{data.map((p, i) => <tr key={i}><td>{p.title}</td><td>{formatValue(p.value)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
