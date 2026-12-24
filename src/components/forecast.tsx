"use client";

import type { ReactNode } from "react";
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
 * The rest of today hour by hour, and tomorrow in three parts. The hours come with the weather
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
  // The hour going on is in the pill above.
  const rest = forecast.filter((item) => item.time > hour && item.time.startsWith(today));
  const next = forecast.filter((item) => item.time.startsWith(tomorrow));
  const awake = next.filter((item) => hourOf(item) >= PARTS[0][1]);
  if (rest.length === 0 && awake.length === 0) {
    return (
      <ForecastCard>
        <p className="text-sm text-stone-500">{strings.sky.forecastFailed}</p>
      </ForecastCard>
    );
  }
  return (
    <ForecastCard>
      <div className="space-y-4">
        {rest.length > 0 && (
          <section>
            <PartHeading title={strings.sky.restOfToday} summary={summarizeHours(rest)} today />
            {/* Out to the card's edges, so it shows that there is more to the side. */}
            <ul className="-mx-5 flex overflow-x-auto px-3 [scrollbar-width:none]" tabIndex={0} aria-label={strings.sky.restOfToday}>
              {rest.map((item) => (
                <li key={item.time} className="flex w-14 shrink-0 flex-col items-center text-center">
                  <span className="text-xs text-stone-500">{item.time.slice(11, 13)}</span>
                  <WeatherIcon kind={item.kind} light={item.light} size={28} />
                  <span className="font-semibold">{item.temperature}°</span>
                  {/* No empty line under a dry day. */}
                  {rest.some((other) => wetText(other.wet)) && (
                    <span className="h-4 text-xs whitespace-nowrap text-sky-300">{wetText(item.wet)}</span>
                  )}
                </li>
              ))}
            </ul>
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
function PartHeading({ title, summary, today = false }: { title: string; summary: ForecastPart | null; today?: boolean }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 className={`text-sm font-semibold ${today ? "text-mint" : "text-lilac"}`}>{title}</h3>
      {summary && (
        <p className="text-xs text-stone-500">
          {strings.sky.degrees(summary.low, summary.high)} · {strings.sky.wind(summary.wind)}
        </p>
      )}
    </div>
  );
}

const CLOUD = "M9 25h14a5.5 5.5 0 0 0 .7-10.95A7.5 7.5 0 0 0 9.4 15.1 5 5 0 0 0 9 25z";

function WeatherIcon({ kind, light, size }: { kind: WeatherKind; light: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={WEATHER_TEXT[kind]} className="my-1">
      {kind === "clear" &&
        (light ? (
          <g stroke="#ffd166" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="16" cy="16" r="6" fill="#ffd166" stroke="none" />
            <path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.1 2.1M22.4 22.4l2.1 2.1M24.5 7.5l-2.1 2.1M9.6 22.4l-2.1 2.1" />
          </g>
        ) : (
          <path d="M20 5a11 11 0 1 0 7 15.5A9.5 9.5 0 0 1 20 5z" fill="#e8e4ff" />
        ))}
      {kind === "cloudy" && <path d={CLOUD} fill="#b9c6de" />}
      {(kind === "rain" || kind === "snow") && (
        <>
          <path d={CLOUD} fill="#8fa1c2" transform="translate(0 -5)" />
          {kind === "rain" ? (
            <path d="M11 23l-1.5 4M16.5 23L15 27M22 23l-1.5 4" stroke="#7cc4ff" strokeWidth="2.2" strokeLinecap="round" />
          ) : (
            <g fill="#ffffff">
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
