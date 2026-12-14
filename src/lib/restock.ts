/** "Mangler vi?": things bought regularly that are due again. Pure, so it can be tested. */

export type TickStats = {
  key: string;
  text: string;
  emoji: string | null;
  /** Distinct days ticked off, in the window. */
  days: number;
  firstDay: string;
  lastDay: string;
};

export type RestockSuggestion = { key: string; text: string; emoji: string | null };

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);

/** At least this many days bought before an item is suggested. */
export const MIN_DAYS = 3;
/** How many suggestions at most. */
export const MAX_SUGGESTIONS = 8;

/**
 * Items bought on at least MIN_DAYS days, not on the list, and not bought for about as
 * long as usual between two buys. The most often bought first.
 */
export function restockSuggestions(
  stats: TickStats[],
  today: string,
  onList: Set<string>,
): RestockSuggestion[] {
  const now = dayNumber(today);
  return stats
    .filter((item) => item.days >= MIN_DAYS && !onList.has(item.key))
    .map((item) => {
      const first = dayNumber(item.firstDay);
      const last = dayNumber(item.lastDay);
      const interval = Math.max(1, (last - first) / (item.days - 1));
      const since = now - last;
      return { item, since, due: since / interval };
    })
    // Not bought today, and at least 80 % of the usual time has passed.
    .filter(({ since, due }) => since >= 1 && due >= 0.8)
    // Very overdue means it isn't bought any more: stop suggesting after 4× the usual time.
    .filter(({ due }) => due <= 4)
    .sort((a, b) => b.item.days - a.item.days || b.due - a.due)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ item }) => ({ key: item.key, text: item.text, emoji: item.emoji }));
}
