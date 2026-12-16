/** Days counted for the average a forecast is based on. */
export const FORECAST_DAYS = 14;

export type MonthPoint = {
  /** "2026-12-16" */
  day: string;
  dayOfMonth: number;
  /** Spent that day; null for days still to come. */
  usd: number | null;
  /** Spent this month up to and including that day (actual for past days, forecast for later ones). */
  cumulative: number;
  forecast: boolean;
};

export type UsageForecast = {
  /** Every day of the current month. */
  month: MonthPoint[];
  monthLabel: string;
  spentThisMonth: number;
  forecastThisMonth: number;
  /** Average spend per day over the last FORECAST_DAYS days (fewer if the log is younger). */
  perDay: number;
  /** How many days that average is over. */
  basedOnDays: number;
};

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/**
 * This month's spend day by day, and a straight-line forecast to its end: the average per
 * day of the last FORECAST_DAYS days (or of the days since logging started), for each day left.
 */
export function forecastMonth(daily: { day: string; usd: number }[], today: string): UsageForecast {
  const byDay = new Map(daily.map((row) => [row.day, row.usd]));
  const [year, monthIndex, todayOfMonth] = today.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();

  // The average: over the last FORECAST_DAYS days, but not before the first logged day.
  const first = daily[0]?.day;
  const todayDate = new Date(`${today}T00:00:00Z`);
  let windowSum = 0;
  let basedOnDays = 0;
  for (let back = 0; back < FORECAST_DAYS; back++) {
    const date = new Date(todayDate);
    date.setUTCDate(date.getUTCDate() - back);
    const key = dayKey(date);
    if (first && key < first) break;
    windowSum += byDay.get(key) ?? 0;
    basedOnDays++;
  }
  const perDay = basedOnDays > 0 && first ? windowSum / basedOnDays : 0;

  const month: MonthPoint[] = [];
  let cumulative = 0;
  for (let dayOfMonth = 1; dayOfMonth <= daysInMonth; dayOfMonth++) {
    const key = dayKey(new Date(Date.UTC(year, monthIndex - 1, dayOfMonth)));
    const future = dayOfMonth > todayOfMonth;
    const usd = future ? null : (byDay.get(key) ?? 0);
    cumulative += future ? perDay : usd!;
    month.push({ day: key, dayOfMonth, usd, cumulative, forecast: future });
  }

  const spentThisMonth = month[todayOfMonth - 1].cumulative;
  return {
    month,
    monthLabel: new Intl.DateTimeFormat("da-DK", { month: "long", timeZone: "UTC" }).format(todayDate),
    spentThisMonth,
    forecastThisMonth: month[daysInMonth - 1].cumulative,
    perDay,
    basedOnDays,
  };
}

/** The day the balance runs out at `perDay`, or null when nothing is being spent. */
export function runsOutOn(leftUsd: number, perDay: number, today: string): Date | null {
  if (perDay <= 0 || leftUsd <= 0) return leftUsd <= 0 ? new Date(`${today}T12:00:00Z`) : null;
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.floor(leftUsd / perDay));
  return date;
}
