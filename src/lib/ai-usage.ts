import "server-only";
import { eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";

/** The features that call Claude, as named on the usage page. */
export const AI_FEATURES = {
  "find-shop": "Find side (ønskeseddel)",
  "scan-wishes": "Scan (ønskeseddel)",
  "scan-inventory": "Scan (inventar)",
  "scan-plan": "Scan (plan)",
  "sort-items": "Sortér efter butik og emojis",
  "offer-matching": "Tilbud til listen",
  "offer-prices": "Normalpriser på tilbud",
  "suggest-meals": "Foreslå retter",
  "find-ingredients": "Find ingredienser",
  "find-recipe": "Find opskrift",
  "link-price": "Pris på link (ønskeseddel)",
  /** No longer used (shops are looked up at e-mærket without Claude); names its earlier use. */
  "shop-rating": "Trustpilot-score (ønskeseddel)",
  "dinner-offers": "Tilbud til aftensmad (sortering)",
  "voice-recipe": "Ret opskrift med tale",
  "recipe-drawing": "Tegning af retten",
  "voice-list": "Ret liste med tale",
} as const;

export type AiFeature = keyof typeof AI_FEATURES;

/** List prices in USD per million tokens. Cache writes are the 5-minute kind (1.25 × input). */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};
const WEB_SEARCH_USD = 10 / 1000;

/** The usage block of a Messages response (beta or not); only the fields read here. */
type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};

export function costOf(model: string, usage: Usage): number {
  const price = PRICES[model] ?? PRICES["claude-opus-5-5"];
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const searches = usage.server_tool_use?.web_search_requests ?? 0;
  return (
    (usage.input_tokens * price.input +
      cacheWrite * price.input * 1.25 +
      cacheRead * price.cacheRead +
      usage.output_tokens * price.output) /
      1_000_000 +
    searches * WEB_SEARCH_USD
  );
}

/**
 * Logs one Claude response's usage for the usage page. Never throws: a failed log must not
 * fail the feature that made the call.
 */
export async function recordAiUsage(feature: AiFeature, model: string, usage: Usage): Promise<void> {
  try {
    await db.insert(schema.aiUsage).values({
      feature,
      model,
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
      webSearches: usage.server_tool_use?.web_search_requests ?? 0,
      costUsd: costOf(model, usage),
    });
  } catch (error) {
    console.error("Logging AI usage failed:", error);
  }
}

export type FeatureUsage = {
  feature: string;
  label: string;
  calls: number;
  monthUsd: number;
  totalUsd: number;
};

export type UsageOverview = {
  features: FeatureUsage[];
  monthUsd: number;
  totalUsd: number;
  /** The balance as last entered and what was used since; null until one is entered. */
  balance: { enteredUsd: number; setAt: Date; usedSinceUsd: number; leftUsd: number } | null;
};

/** Usage per feature (this month in Copenhagen time, and in all), plus what is left. */
export async function getUsageOverview(): Promise<UsageOverview> {
  const monthStart = sql`(date_trunc('month', now() at time zone 'Europe/Copenhagen') at time zone 'Europe/Copenhagen')`;
  const [rows, [balance]] = await Promise.all([
    db
      .select({
        feature: schema.aiUsage.feature,
        calls: sql<number>`count(*)::int`,
        totalUsd: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}), 0)::float8`,
        monthUsd: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}) filter (where ${schema.aiUsage.createdAt} >= ${monthStart}), 0)::float8`,
      })
      .from(schema.aiUsage)
      .groupBy(schema.aiUsage.feature),
    db.select().from(schema.aiBalance).where(eq(schema.aiBalance.id, "main")),
  ]);

  const features = rows
    .map((row) => ({ ...row, label: AI_FEATURES[row.feature as AiFeature] ?? row.feature }))
    .sort((a, b) => b.totalUsd - a.totalUsd);

  let left: UsageOverview["balance"] = null;
  if (balance) {
    const [{ used }] = await db
      .select({ used: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}), 0)::float8` })
      .from(schema.aiUsage)
      .where(gte(schema.aiUsage.createdAt, balance.setAt));
    left = {
      enteredUsd: balance.balanceUsd,
      setAt: balance.setAt,
      usedSinceUsd: used,
      leftUsd: balance.balanceUsd - used,
    };
  }

  return {
    features,
    monthUsd: features.reduce((sum, row) => sum + row.monthUsd, 0),
    totalUsd: features.reduce((sum, row) => sum + row.totalUsd, 0),
    balance: left,
  };
}

/** Stores the credit balance shown in the Anthropic Console right now. */
export async function setAiBalance(balanceUsd: number): Promise<void> {
  const now = new Date();
  await db
    .insert(schema.aiBalance)
    .values({ id: "main", balanceUsd, setAt: now })
    .onConflictDoUpdate({ target: schema.aiBalance.id, set: { balanceUsd, setAt: now } });
}

/** What was spent per day (Copenhagen dates, "2026-12-16"), for the last `days` days. */
/** Calls and cost per day and feature for the last `days` days, for a period marked on the chart. */
export async function getDailyFeatureUsage(days = 62): Promise<{ day: string; feature: string; calls: number; usd: number }[]> {
  const day = sql<string>`to_char((${schema.aiUsage.createdAt} at time zone 'Europe/Copenhagen')::date, 'YYYY-MM-DD')`;
  return db
    .select({
      day,
      feature: schema.aiUsage.feature,
      calls: sql<number>`count(*)::int`,
      usd: sql<number>`sum(${schema.aiUsage.costUsd})::float8`,
    })
    .from(schema.aiUsage)
    .where(gte(schema.aiUsage.createdAt, sql`now() - make_interval(days => ${days})`))
    .groupBy(day, schema.aiUsage.feature);
}

export async function getDailyUsage(days = 62): Promise<{ today: string; daily: { day: string; usd: number }[] }> {
  const day = sql<string>`to_char((${schema.aiUsage.createdAt} at time zone 'Europe/Copenhagen')::date, 'YYYY-MM-DD')`;
  const rows = await db
    .select({ day, usd: sql<number>`sum(${schema.aiUsage.costUsd})::float8` })
    .from(schema.aiUsage)
    .where(gte(schema.aiUsage.createdAt, sql`now() - make_interval(days => ${days})`))
    .groupBy(day)
    .orderBy(day);
  // "sv-SE" writes dates as 2026-12-16.
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date());
  return { today, daily: rows };
}
