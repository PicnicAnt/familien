"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { MonthPoint } from "@/lib/usage-forecast";
import { strings } from "@/lib/strings";

// The series: violet, validated against the card surface (#121d38) for lightness, chroma and contrast.
const SERIES = "#9887ef";
const HEIGHT = 190;
const PAD = { top: 22, right: 14, bottom: 26, left: 46 };

const usd = (value: number, digits = 2) =>
  new Intl.NumberFormat("da-DK", {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
const dateLabel = new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("da-DK", { weekday: "long", timeZone: "UTC" });

/** Clean y-axis steps: 1, 2 or 5 × a power of ten, about three of them. */
function ticks(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const result: number[] = [];
  for (let value = 0; value <= max + step * 0.001; value += step) result.push(value);
  if (result[result.length - 1] < max) result.push(result[result.length - 1] + step);
  return result;
}

/** A marked period: the first and last day's index in the month, first <= last. */
export type Period = [number, number];

/**
 * The month's spend added up day by day: a line up to today, a dashed forecast to the end of
 * the month. Hover, touch or the arrow keys show each day; dragging across it (or Shift with
 * the arrow keys) marks a period of days up to today.
 */
export function UsageChart({
  month,
  todayOfMonth,
  period,
  onPeriod,
}: {
  month: MonthPoint[];
  todayOfMonth: number;
  period: Period | null;
  onPeriod: (period: Period | null) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  /** The day a drag started on, while the pointer is down. */
  const dragFrom = useRef<number | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const yTicks = ticks(month[month.length - 1].cumulative);
  const yMax = yTicks[yTicks.length - 1] || 1;
  const plotWidth = Math.max(width - PAD.left - PAD.right, 1);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) => PAD.left + (plotWidth * index) / Math.max(month.length - 1, 1);
  const y = (value: number) => PAD.top + plotHeight - (plotHeight * value) / yMax;

  const today = todayOfMonth - 1;
  const actual = month.slice(0, today + 1);
  const linePath = actual.map((point, index) => `${index ? "L" : "M"}${x(index)},${y(point.cumulative)}`).join("");
  const areaPath = `${linePath}L${x(today)},${y(0)}L${x(0)},${y(0)}Z`;
  const forecastPath = month
    .slice(today)
    .map((point, index) => `${index ? "L" : "M"}${x(today + index)},${y(point.cumulative)}`)
    .join("");
  const last = month[month.length - 1];
  const xTicks = [1, 8, 15, 22, month.length].map((day) => day - 1);

  function dayAt(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.round(((event.clientX - box.left - PAD.left) / plotWidth) * (month.length - 1));
    return Math.min(Math.max(index, 0), month.length - 1);
  }
  const span = (a: number, b: number): Period => [Math.min(a, b, today), Math.min(Math.max(a, b), today)];
  function down(event: PointerEvent<SVGSVGElement>) {
    const index = dayAt(event);
    setActive(index);
    dragFrom.current = index;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const index = dayAt(event);
    setActive(index);
    // A drag over two or more days marks them.
    if (dragFrom.current !== null && index !== dragFrom.current) onPeriod(span(dragFrom.current, index));
  }
  function up() {
    dragFrom.current = null;
  }
  function step(event: KeyboardEvent<SVGSVGElement>) {
    const moveBy = { ArrowLeft: -1, ArrowRight: 1, Home: -month.length, End: month.length }[event.key];
    if (event.key === "Escape" && period) {
      onPeriod(null);
      return;
    }
    if (moveBy === undefined) return;
    event.preventDefault();
    const from = active ?? today;
    const next = Math.min(Math.max(from + moveBy, 0), month.length - 1);
    // Shift with the arrows marks from where the period (or the shown day) began.
    if (event.shiftKey) {
      const anchor = period ? (from === period[0] ? period[1] : period[0]) : from;
      onPeriod(span(anchor, next));
    }
    setActive(next);
  }

  const point = active !== null ? month[active] : null;
  const date = point ? new Date(`${point.day}T00:00:00Z`) : null;

  return (
    <div ref={frame} className="relative select-none">
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={strings.usage.chartLabel(usd(month[today].cumulative), usd(last.cumulative))}
          tabIndex={0}
          onPointerMove={move}
          onPointerDown={down}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => dragFrom.current === null && setActive(null)}
          onKeyDown={step}
          onBlur={() => setActive(null)}
          className="block touch-pan-y rounded-lg outline-offset-4 focus:outline-none focus-visible:outline-2"
        >
          <defs>
            <linearGradient id="usage-wash" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={SERIES} stopOpacity="0.28" />
              <stop offset="1" stopColor={SERIES} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Recessive grid: solid hairlines and the y values. */}
          {yTicks.map((value) => (
            <g key={value}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke="#2a3a62" strokeWidth="1" />
              <text x={PAD.left - 8} y={y(value)} dy="0.32em" textAnchor="end" className="fill-stone-500 text-[11px] tabular-nums">
                {usd(value, value > 0 && value < 1 ? 2 : 0)}
              </text>
            </g>
          ))}
          {xTicks.map((index) => (
            <text key={index} x={x(index)} y={HEIGHT - 6} textAnchor="middle" className="fill-stone-500 text-[11px] tabular-nums">
              {month[index].dayOfMonth}.
            </text>
          ))}

          {/* The marked period: a band behind the line, from half a day before to half a day after. */}
          {period && (
            <rect
              x={x(period[0]) - plotWidth / Math.max(month.length - 1, 1) / 2}
              y={PAD.top}
              width={x(period[1]) - x(period[0]) + plotWidth / Math.max(month.length - 1, 1)}
              height={plotHeight}
              rx="4"
              fill={SERIES}
              fillOpacity="0.14"
              stroke={SERIES}
              strokeOpacity="0.45"
              strokeWidth="1"
            />
          )}

          <path d={areaPath} fill="url(#usage-wash)" />
          {today < month.length - 1 && (
            <path d={forecastPath} fill="none" stroke={SERIES} strokeOpacity="0.75" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" />
          )}
          <path d={linePath} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

          {/* The forecast's end, named and valued. */}
          {today < month.length - 1 && (
            <g>
              <circle cx={x(month.length - 1)} cy={y(last.cumulative)} r="4" fill="#121d38" stroke={SERIES} strokeWidth="2" />
              <text
                x={x(month.length - 1)}
                y={y(last.cumulative) - 10}
                textAnchor="end"
                className="fill-stone-600 text-[11px] font-medium tabular-nums"
              >
                {strings.usage.forecastShort} {usd(last.cumulative)}
              </text>
            </g>
          )}

          {/* Today: the latest actual figure, ringed in the surface colour. */}
          <circle cx={x(today)} cy={y(month[today].cumulative)} r="6" fill="#121d38" />
          <circle cx={x(today)} cy={y(month[today].cumulative)} r="4" fill={SERIES} />

          {point && (
            <g pointerEvents="none">
              <line x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={PAD.top + plotHeight} stroke="#b8c3e6" strokeOpacity="0.5" strokeWidth="1" />
              <circle cx={x(active!)} cy={y(point.cumulative)} r="6" fill="#121d38" />
              <circle cx={x(active!)} cy={y(point.cumulative)} r="4" fill={SERIES} fillOpacity={point.forecast ? 0.6 : 1} />
            </g>
          )}
        </svg>
      )}
      {width === 0 && <div style={{ height: HEIGHT }} />}

      {point && date && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-xl bg-night/95 px-3 py-2 text-xs shadow-lg ring-1 ring-[rgba(255,255,255,0.12)]"
          style={{
            left: Math.min(Math.max(x(active!) - 72, 0), Math.max(width - 150, 0)),
          }}
        >
          <p className="text-stone-500">
            {weekday.format(date)} {dateLabel.format(date)}
          </p>
          <p className="mt-1 flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: SERIES }} />
            <span className="text-sm font-semibold text-stone-800 tabular-nums">{usd(point.cumulative)}</span>
            <span className="text-stone-500">{point.forecast ? strings.usage.forecastTotal : strings.usage.soFar}</span>
          </p>
          {!point.forecast && (
            <p className="mt-0.5 pl-5 text-stone-500">
              {strings.usage.thatDay(usd(point.usd ?? 0, (point.usd ?? 0) > 0 && (point.usd ?? 0) < 0.01 ? 4 : 2))}
            </p>
          )}
        </div>
      )}

      {/* The same figures as a table, for screen readers. */}
      <table className="sr-only">
        <caption>{strings.usage.tableCaption}</caption>
        <thead>
          <tr>
            <th>{strings.usage.day}</th>
            <th>{strings.usage.thatDayHeader}</th>
            <th>{strings.usage.soFar}</th>
          </tr>
        </thead>
        <tbody>
          {month.map((row) => (
            <tr key={row.day}>
              <td>{row.day}</td>
              <td>{row.usd === null ? strings.usage.forecastShort : usd(row.usd)}</td>
              <td>{usd(row.cumulative)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
