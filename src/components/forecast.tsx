"use client";

import { Fragment, useId, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Card } from "@/components/card";
import { WEATHER_TEXT, WeatherSimulation, useSky } from "@/components/sky";
import { Bone } from "@/components/skeleton";
import { addDaysIso, LOCALE } from "@/lib/dates";
import { summarizeHours, windStrength, type ForecastHour, type ForecastPart, type WeatherKind, type WindStrength } from "@/lib/sky";
import { strings } from "@/lib/strings";

/** The days after today that are shown, so today and they are a whole week. */
const DAYS_AHEAD = 6;
/** The curve of the days ahead has a point for every this many hours. */
const STEP_HOURS = 3;

const wetFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
/** "0,4 mm", or nothing when it rounds to none. */
const wetText = (mm: number) => (mm >= 0.05 ? strings.sky.wet(wetFormat.format(mm)) : null);

const hourOf = (hour: ForecastHour) => Number(hour.time.slice(11, 13));

const weekdayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: "short", timeZone: "UTC" });
/** "man" for "2026-12-28". */
const weekdayOf = (day: string) => weekdayFormat.format(new Date(`${day}T12:00:00Z`)).replace(".", "");

/**
 * The rest of today as a curve, and the days after it as another. The hours come with the weather
 * (SkyProvider), so they are the phone's own place, or Aabybro.
 */
export function Forecast() {
  const { forecast, hour } = useSky();
  if (forecast === null || hour === null) {
    return (
      <ForecastCard>
        <div className="space-y-4" role="status" aria-label={strings.loading}>
          <Bone className="h-28 w-full" />
          <Bone className="h-44 w-full" />
        </div>
      </ForecastCard>
    );
  }
  const today = hour.slice(0, 10);
  const tomorrow = addDaysIso(today, 1);
  // From the hour going on to midnight, so the curve has two points even at 23.
  const rest = forecast.filter((item) => item.time >= hour && item.time <= `${tomorrow}T00:00`);
  // Whole days, up to and with the midnight that ends the last one.
  const ahead = forecast.filter(
    (item) => item.time >= `${tomorrow}T00:00` && item.time <= `${addDaysIso(today, DAYS_AHEAD + 1)}T00:00`,
  );
  if (rest.length < 2 && ahead.length < 2) {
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
        {ahead.length > 1 && (
          <section>
            <DaysGraph hours={ahead} />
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

/** "De næste dage" with "5° til 9° · vind op til 5 m/s" to the right. */
function PartHeading({
  title,
  summary,
  detail,
  today = false,
  windLine = false,
}: {
  title: string;
  summary: ForecastPart | null;
  /** Shown instead of the summary. */
  detail?: string;
  today?: boolean;
  /** Marks the wind with a piece of its line in the graph. */
  windLine?: boolean;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 className={`text-sm font-semibold ${today ? "text-mint" : "text-lilac"}`}>{title}</h3>
      {detail && <p className="text-xs font-medium text-stone-800">{detail}</p>}
      {!detail && summary && (
        <p className="text-xs text-stone-500">
          {strings.sky.degrees(summary.low, summary.high)} ·{" "}
          {windLine && (
            <svg aria-hidden width="16" height="4" className="mr-1 inline-block align-middle">
              <path d="M0 2h16" stroke={windColor(summary.wind)} strokeWidth="2" strokeDasharray="6 4" />
            </svg>
          )}
          {strings.sky.wind(summary.wind)}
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

/** The wind line's colour: the redder, the harder it blows. */
const WIND_COLOR: Record<WindStrength, string> = {
  light: "#7ee0c3",
  moderate: "#7ee0c3",
  fresh: "#ffc94d",
  strong: "#ff9a4d",
  gale: "#ff6b6b",
};
const windColor = (speed: number) => WIND_COLOR[windStrength(speed)];
/** The wind that reaches the top of its strip (m/s). The same every day, so its height tells the strength. */
const WIND_TOP = 20;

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

/** A labelled place on a curve: a temperature above it, and the weather and a name under it. */
type Mark = {
  key: string;
  /** Where along the hours, as an index into them (may fall between two). */
  at: number;
  /** The number above the curve, and the temperature it stands at. */
  high: { shown: number; y: number };
  /** The same below the curve. */
  low?: { shown: number; y: number };
  part: ForecastPart | null;
  name: string;
};

const readHour = (time: string, item: ForecastHour) =>
  [time, WEATHER_TEXT[item.kind], `${Math.round(item.temperature)}°`, wetText(item.wet), strings.sky.hourWind(item.wind)]
    .filter(Boolean)
    .join(" · ");

/** The temperature from now to midnight. A few hours have their temperature, icon and rain; the wind is a line of its own. */
function TodayGraph({ hours }: { hours: ForecastHour[] }) {
  const step = Math.ceil(hours.length / MAX_LABELS);
  const describe = (item: ForecastHour) => readHour(item.time.slice(11, 16), item);
  return (
    <Graph
      title={strings.sky.restOfToday}
      today
      showWind
      hours={hours}
      summary={summarizeHours(hours)}
      describe={describe}
      spoken={hours.map(describe)}
      marks={hours.flatMap((item, i) =>
        i % step === 0
          ? {
              key: item.time,
              at: i,
              high: { shown: item.temperature, y: item.temperature },
              part: summarizeHours(hours.slice(i, i + step)),
              name: i === 0 ? strings.sky.now : item.time.slice(11, 13),
            }
          : [],
      )}
    />
  );
}

/** The days after today as one curve. Each day has its highest and lowest temperature, icon and rain. */
function DaysGraph({ hours }: { hours: ForecastHour[] }) {
  // A point for every few hours, with the weather of the hours it stands for.
  const points = hours.flatMap((item, i) => {
    if (hourOf(item) % STEP_HOURS !== 0) return [];
    const part = summarizeHours(hours.slice(i, i + STEP_HOURS));
    return part ? { ...item, kind: part.kind, wet: part.wet, wind: part.wind } : [];
  });
  if (points.length < 2) return null;
  const dayOf = (item: ForecastHour) => item.time.slice(0, 10);
  // The midnight at the end only finishes the curve; it isn't a day of its own.
  const days = [...new Set(points.slice(0, -1).map(dayOf))];
  const marks = days.flatMap((day): Mark[] => {
    const part = summarizeHours(hours.filter((item) => dayOf(item) === day));
    const from = points.findIndex((item) => dayOf(item) === day);
    const next = points.findIndex((item) => dayOf(item) > day);
    const to = next < 0 ? points.length - 1 : next;
    if (!part) return [];
    // Clear of the curve all through the day, as the numbers stand in the middle of it.
    const temperatures = points.slice(from, to + 1).map((item) => item.temperature);
    return [
      {
        key: day,
        at: (from + to) / 2,
        high: { shown: part.high, y: Math.max(...temperatures) },
        low: { shown: part.low, y: Math.min(...temperatures) },
        // In winter most of a day is dark; the icon is for the day.
        part: { ...part, light: true },
        name: weekdayOf(day),
      },
    ];
  });
  return (
    <Graph
      title={strings.sky.nextDays}
      hours={points}
      summary={summarizeHours(hours)}
      describe={(item) => readHour(`${weekdayOf(dayOf(item))} ${item.time.slice(11, 16)}`, item)}
      spoken={marks.map(({ name, part }) =>
        part
          ? [name, WEATHER_TEXT[part.kind], strings.sky.degrees(part.low, part.high), wetText(part.wet), strings.sky.wind(part.wind)]
              .filter(Boolean)
              .join(" · ")
          : name,
      )}
      marks={marks}
      dividers={points.flatMap((item, i) => (i > 0 && i < points.length - 1 && hourOf(item) === 0 ? i : []))}
    />
  );
}

/**
 * A curve of the temperature, coloured by the weather of each hour. A finger (or the mouse)
 * along it reads any hour.
 */
function Graph({
  title,
  today = false,
  hours,
  summary,
  describe,
  spoken,
  marks,
  showWind = false,
  dividers = [],
}: {
  title: string;
  today?: boolean;
  hours: ForecastHour[];
  summary: ForecastPart | null;
  /** The hour under the finger, in words. */
  describe: (item: ForecastHour) => string;
  /** The graph for a screen reader. */
  spoken: string[];
  marks: Mark[];
  /** The wind as a dashed line in a strip at the bottom of the graph, below the temperature. */
  showWind?: boolean;
  /** Hours (as indexes) with a line, where a new day starts. */
  dividers?: number[];
}) {
  const gradient = useId();
  const windGradient = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const last = hours.length - 1;
  const temperatures = hours.map((item) => item.temperature);
  const middle = (Math.min(...temperatures) + Math.max(...temperatures)) / 2;
  const span = Math.max(MIN_SPAN, Math.max(...temperatures) - Math.min(...temperatures));
  const hasWet = marks.some(({ part }) => part && wetText(part.wet));
  const hasLows = marks.some((mark) => mark.low);
  const xOf = (index: number) => (index / last) * BOX;
  // Room above for the numbers, and below as well when there are some there.
  // The wind's strip takes the bottom, so the two lines never cross.
  const [center, room] = showWind ? [46, 32] : [hasLows ? 50 : 60, 50];
  const yOf = (temperature: number) => center - ((temperature - middle) / span) * room;
  const windY = (speed: number) => 96 - (Math.min(speed, WIND_TOP) / WIND_TOP) * 28;
  const points = hours.map((item, i) => ({ x: xOf(i), y: yOf(item.temperature) }));
  const path = curvePath(points);
  const windPath = curvePath(hours.map((item, i) => ({ x: xOf(i), y: windY(item.wind) })));
  const at = picked === null ? null : Math.min(picked, last);
  const current = at === null ? undefined : hours[at];
  const pick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.round(((event.clientX - box.left) / box.width) * last);
    setPicked(Math.min(last, Math.max(0, index)));
  };
  const clear = () => setPicked(null);
  const faded = `transition-opacity ${current ? "opacity-40" : ""}`;

  return (
    <>
      <PartHeading title={title} summary={summary} detail={current && describe(current)} today={today} windLine={showWind} />
      <ul className="sr-only">
        {spoken.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {/* Room at the sides for today's first and last label, which are centred on their hour. */}
      <div aria-hidden className={today ? "px-3.5" : ""}>
        <div
          className="relative cursor-crosshair touch-pan-y select-none"
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerUp={(event) => event.pointerType !== "mouse" && clear()}
          onPointerLeave={clear}
          onPointerCancel={clear}
        >
          <div className={`relative ${hasLows ? "h-36" : "h-28"}`}>
            {dividers.map((index) => (
              <span key={index} className="absolute inset-y-0 w-px bg-stone-200" style={{ left: `${xOf(index)}%` }} />
            ))}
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
                {showWind && (
                  <linearGradient id={windGradient} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={BOX} y2="0">
                    {hours.map((item, i) => (
                      <stop key={i} offset={i / last} stopColor={windColor(item.wind)} />
                    ))}
                  </linearGradient>
                )}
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
              {showWind && (
                <path
                  d={windPath}
                  fill="none"
                  stroke={`url(#${windGradient})`}
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
            {marks.map(({ key, at: index, high, low }) => (
              <Fragment key={key}>
                <span
                  className={`absolute -translate-x-1/2 -translate-y-full pb-1.5 text-sm font-semibold ${faded}`}
                  style={{ left: `${xOf(index)}%`, top: `${yOf(high.y)}%` }}
                >
                  {Math.round(high.shown)}°
                </span>
                {low && (
                  <span
                    className={`absolute -translate-x-1/2 pt-1.5 text-xs text-stone-500 ${faded}`}
                    style={{ left: `${xOf(index)}%`, top: `${yOf(low.y)}%` }}
                  >
                    {Math.round(low.shown)}°
                  </span>
                )}
              </Fragment>
            ))}
            {current && at !== null && (
              <>
                <span className="absolute inset-y-0 w-px bg-stone-400" style={{ left: `${points[at].x}%` }} />
                <span
                  className="absolute size-3 -translate-1/2 rounded-full ring-2 ring-night"
                  style={{ left: `${points[at].x}%`, top: `${points[at].y}%`, background: KIND_COLOR[current.kind] }}
                />
                {showWind && (
                  <span
                    className="absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-night"
                    style={{ left: `${points[at].x}%`, top: `${windY(current.wind)}%`, background: windColor(current.wind) }}
                  />
                )}
              </>
            )}
          </div>
          <div className={`relative ${hasWet ? "h-[4.5rem]" : "h-14"}`}>
            {marks.map(({ key, at: index, part, name }) => (
              <span
                key={key}
                className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
                style={{ left: `${xOf(index)}%` }}
              >
                {part && <WeatherIcon kind={part.kind} light={part.light} size={26} />}
                <span className="text-xs text-stone-500">{name}</span>
                {part && hasWet && <span className="h-4 text-[0.6875rem] whitespace-nowrap text-sky-300">{wetText(part.wet)}</span>}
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
