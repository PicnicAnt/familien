"use client";

import { useId, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Card } from "@/components/card";
import { WEATHER_TEXT, WeatherSimulation, useSky } from "@/components/sky";
import { Bone } from "@/components/skeleton";
import { addDaysIso, LOCALE } from "@/lib/dates";
import { summarizeHours, type ForecastHour, type ForecastPart, type WeatherKind } from "@/lib/sky";
import { strings } from "@/lib/strings";

/** The parts of tomorrow: from and up to these hours. The night is left out. */
const PARTS = [
  [strings.sky.forecastMorning, 6, 12],
  [strings.sky.forecastAfternoon, 12, 18],
  [strings.sky.forecastEvening, 18, 24],
] as const;

const wetFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
/** "0,4 mm", or nothing when it rounds to none. */
const wetText = (mm: number) => (mm >= 0.05 ? strings.sky.wet(wetFormat.format(mm)) : null);

const hourOf = (hour: ForecastHour) => Number(hour.time.slice(11, 13));

/**
 * The rest of today as a curve, and tomorrow in three parts. The hours come with the weather
 * (SkyProvider), so they are the phone's own place, or Aabybro.
 */
export function Forecast() {
  const { forecast, hour } = useSky();
  if (forecast === null || hour === null) {
    return (
      <ForecastCard>
        <div className="space-y-4" role="status" aria-label={strings.loading}>
          <Bone className="h-28 w-full" />
          <Bone className="h-32 w-full" />
        </div>
      </ForecastCard>
    );
  }
  const today = hour.slice(0, 10);
  const tomorrow = addDaysIso(today, 1);
  // From the hour going on to midnight, so the curve has two points even at 23.
  const rest = forecast.filter((item) => item.time >= hour && item.time <= `${tomorrow}T00:00`);
  const next = forecast.filter((item) => item.time.startsWith(tomorrow));
  const awake = next.filter((item) => hourOf(item) >= PARTS[0][1]);
  if (rest.length < 2 && awake.length === 0) {
    return (
      <ForecastCard>
        <p className="text-sm text-stone-500">{strings.sky.forecastFailed}</p>
      </ForecastCard>
    );
  }
  return (
    <ForecastCard>
      <div className="space-y-4">
        {rest.length > 1 && (
          <section>
            <TodayGraph hours={rest} />
          </section>
        )}
        {awake.length > 0 && (
          <section>
            <PartHeading title={strings.sky.tomorrow} summary={summarizeHours(awake)} />
            <ul className="grid grid-cols-3 gap-2">
              {PARTS.map(([name, from, to]) => {
                const part = summarizeHours(next.filter((item) => hourOf(item) >= from && hourOf(item) < to));
                return (
                  part && (
                    <li key={name} className="flex flex-col items-center rounded-2xl bg-stone-100 px-1 py-2 text-center">
                      <span className="text-xs text-stone-500">{name}</span>
                      <WeatherIcon kind={part.kind} light={part.light} size={32} />
                      <span className="text-sm font-semibold whitespace-nowrap">{strings.sky.degrees(part.low, part.high)}</span>
                      <span className="h-4 text-xs text-sky-300">{wetText(part.wet)}</span>
                    </li>
                  )
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </ForecastCard>
  );
}

/** The simulation is at the bottom, also while there is no forecast to show. */
function ForecastCard({ children }: { children: ReactNode }) {
  return (
    <Card title={strings.sky.forecast} icon="weather">
      {children}
      <WeatherSimulation />
    </Card>
  );
}

/** "I morgen" with "5° til 9° · vind op til 5 m/s" to the right. */
function PartHeading({
  title,
  summary,
  detail,
  today = false,
}: {
  title: string;
  summary: ForecastPart | null;
  /** Shown instead of the summary. */
  detail?: string;
  today?: boolean;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 className={`text-sm font-semibold ${today ? "text-mint" : "text-lilac"}`}>{title}</h3>
      {detail && <p className="text-xs font-medium text-stone-800">{detail}</p>}
      {!detail && summary && (
        <p className="text-xs text-stone-500">
          {strings.sky.degrees(summary.low, summary.high)} · {strings.sky.wind(summary.wind)}
        </p>
      )}
    </div>
  );
}

/** The curve's colour for each weather; the icons under it wear the same. */
const KIND_COLOR: Record<WeatherKind, string> = {
  clear: "#ffc94d",
  cloudy: "#a9b4cc",
  rain: "#2f8fff",
  snow: "#ffffff",
};

/** The curve is drawn in a box of 100 by 100, stretched to the card. */
const BOX = 100;
/** Fewest degrees from bottom to top, so a steady day isn't drawn as mountains. */
const MIN_SPAN = 4;
/** At most this many hours get an icon and a temperature. */
const MAX_LABELS = 7;

/** A smooth curve through the points that never swings past them (monotone cubic). */
function curvePath(points: { x: number; y: number }[]) {
  const slope = (i: number) => (points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x);
  const tangents = points.map((_, i) => {
    if (i === 0) return slope(0);
    if (i === points.length - 1) return slope(i - 1);
    const [before, after] = [slope(i - 1), slope(i)];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points
    .map((point, i) => {
      if (i === 0) return `M${point.x} ${point.y}`;
      const from = points[i - 1];
      const third = (point.x - from.x) / 3;
      return `C${from.x + third} ${from.y + third * tangents[i - 1]} ${point.x - third} ${point.y - third * tangents[i]} ${point.x} ${point.y}`;
    })
    .join(" ");
}

/**
 * The temperature from now to midnight, the curve coloured by the weather of each hour. A few
 * hours have their temperature, icon and rain; a finger (or the mouse) along it reads any hour.
 */
function TodayGraph({ hours }: { hours: ForecastHour[] }) {
  const gradient = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const last = hours.length - 1;
  const temperatures = hours.map((item) => item.temperature);
  const middle = (Math.min(...temperatures) + Math.max(...temperatures)) / 2;
  const span = Math.max(MIN_SPAN, Math.max(...temperatures) - Math.min(...temperatures));
  const points = hours.map((item, i) => ({
    x: (i / last) * BOX,
    // Room above for the numbers and a little below.
    y: 60 - ((item.temperature - middle) / span) * 50,
  }));
  const path = curvePath(points);
  const step = Math.ceil(hours.length / MAX_LABELS);
  const labels = hours.flatMap((item, i) =>
    i % step === 0 ? { i, item, part: summarizeHours(hours.slice(i, i + step)) } : [],
  );
  const current = picked === null ? undefined : hours[Math.min(picked, last)];
  const clock = (item: ForecastHour) => item.time.slice(11, 16);
  const describe = (item: ForecastHour) =>
    [
      clock(item),
      WEATHER_TEXT[item.kind],
      `${Math.round(item.temperature)}°`,
      wetText(item.wet),
      strings.sky.hourWind(item.wind),
    ]
      .filter(Boolean)
      .join(" · ");
  const pick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = Math.round(((event.clientX - box.left) / box.width) * last);
    setPicked(Math.min(last, Math.max(0, at)));
  };
  const clear = () => setPicked(null);

  return (
    <>
      <PartHeading
        title={strings.sky.restOfToday}
        summary={summarizeHours(hours)}
        detail={current && describe(current)}
        today
      />
      <ul className="sr-only">
        {hours.map((item) => (
          <li key={item.time}>{describe(item)}</li>
        ))}
      </ul>
      {/* Room at the sides for the first and the last label, which are centred on their hour. */}
      <div aria-hidden className="px-3.5">
        <div
          className="relative cursor-crosshair touch-pan-y select-none"
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerUp={(event) => event.pointerType !== "mouse" && clear()}
          onPointerLeave={clear}
          onPointerCancel={clear}
        >
          <div className="relative h-28">
            <svg viewBox={`0 0 ${BOX} ${BOX}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <defs>
                <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={BOX} y2="0">
                  {/* Each hour holds its colour around its point, with a short blend to the next. */}
                  {hours.flatMap((item, i) =>
                    [-0.35, 0.35].map((side) => (
                      <stop
                        key={`${i}:${side}`}
                        offset={Math.min(1, Math.max(0, (i + side) / last))}
                        stopColor={KIND_COLOR[item.kind]}
                      />
                    )),
                  )}
                </linearGradient>
              </defs>
              <path d={`${path} L${BOX} ${BOX} L0 ${BOX} Z`} fill={`url(#${gradient})`} opacity="0.16" />
              <path
                d={path}
                fill="none"
                stroke={`url(#${gradient})`}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {labels.map(({ i, item }) => (
              <span
                key={item.time}
                className={`absolute -translate-x-1/2 -translate-y-full pb-1.5 text-sm font-semibold transition-opacity ${current ? "opacity-40" : ""}`}
                style={{ left: `${points[i].x}%`, top: `${points[i].y}%` }}
              >
                {Math.round(item.temperature)}°
              </span>
            ))}
            {current && picked !== null && (
              <>
                <span className="absolute inset-y-0 w-px bg-stone-400" style={{ left: `${points[Math.min(picked, last)].x}%` }} />
                <span
                  className="absolute size-3 -translate-1/2 rounded-full ring-2 ring-night"
                  style={{
                    left: `${points[Math.min(picked, last)].x}%`,
                    top: `${points[Math.min(picked, last)].y}%`,
                    background: KIND_COLOR[current.kind],
                  }}
                />
              </>
            )}
          </div>
          <div className={`relative ${labels.some(({ part }) => part && wetText(part.wet)) ? "h-[4.5rem]" : "h-14"}`}>
            {labels.map(({ i, item, part }) => (
              <span
                key={item.time}
                className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
                style={{ left: `${points[i].x}%` }}
              >
                {part && <WeatherIcon kind={part.kind} light={part.light} size={26} />}
                <span className="text-xs text-stone-500">{i === 0 ? strings.sky.now : item.time.slice(11, 13)}</span>
                {part && <span className="text-[0.6875rem] whitespace-nowrap text-sky-300">{wetText(part.wet)}</span>}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

const CLOUD = "M9 25h14a5.5 5.5 0 0 0 .7-10.95A7.5 7.5 0 0 0 9.4 15.1 5 5 0 0 0 9 25z";

function WeatherIcon({ kind, light, size }: { kind: WeatherKind; light: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={WEATHER_TEXT[kind]} className="my-1">
      {kind === "clear" &&
        (light ? (
          <g stroke={KIND_COLOR.clear} strokeWidth="2.2" strokeLinecap="round">
            <circle cx="16" cy="16" r="6" fill={KIND_COLOR.clear} stroke="none" />
            <path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.1 2.1M22.4 22.4l2.1 2.1M24.5 7.5l-2.1 2.1M9.6 22.4l-2.1 2.1" />
          </g>
        ) : (
          <path d="M20 5a11 11 0 1 0 7 15.5A9.5 9.5 0 0 1 20 5z" fill="#e8e4ff" />
        ))}
      {kind === "cloudy" && <path d={CLOUD} fill={KIND_COLOR.cloudy} />}
      {(kind === "rain" || kind === "snow") && (
        <>
          <path d={CLOUD} fill="#8fa1c2" transform="translate(0 -5)" />
          {kind === "rain" ? (
            <path d="M11 23l-1.5 4M16.5 23L15 27M22 23l-1.5 4" stroke={KIND_COLOR.rain} strokeWidth="2.2" strokeLinecap="round" />
          ) : (
            <g fill={KIND_COLOR.snow}>
              <circle cx="10.5" cy="24" r="1.6" />
              <circle cx="16" cy="27" r="1.6" />
              <circle cx="21.5" cy="24" r="1.6" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
