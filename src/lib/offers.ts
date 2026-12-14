import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";
import { and, asc, eq, gte, lt, lte, max, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { STORES, type OfferDto, type StoreId } from "@/lib/stores";

const { storeOffers, storeSyncs } = schema;

/**
 * Tjek's API (the one behind eTilbudsavis.dk). Unofficial and undocumented,
 * so everything here fails soft: on an error the last good offers stay in use.
 */
const TJEK_API = "https://squid-api.tjek.com/v2";
const PAGE_SIZE = 100;
const MAX_PAGES = 20;
/** Offers are refreshed when they are older than this. Catalogues change about once a week. */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
/** After a failed fetch, wait this long before trying again. */
const RETRY_AFTER_MS = 30 * 60 * 1000;

type TjekOffer = {
  id: string;
  heading: string;
  description: string | null;
  pricing: { price: number | null; pre_price?: number | null };
  quantity?: {
    unit?: { symbol?: string } | null;
    size?: { from: number | null; to: number | null } | null;
    pieces?: { from: number | null; to: number | null } | null;
  } | null;
  images?: { thumb?: string | null } | null;
  catalog_id?: string | null;
  run_from: string;
  run_till: string;
};

async function fetchStoreOffers(dealerId: string, storeId: string): Promise<TjekOffer[]> {
  const offers: TjekOffer[] = [];
  const storeFilter = `&store_ids=${storeId}`;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = `${TJEK_API}/offers?dealer_ids=${dealerId}${storeFilter}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Tjek answered ${response.status} for ${dealerId}`);
    const batch = (await response.json()) as TjekOffer[];
    if (!Array.isArray(batch)) throw new Error(`Unexpected answer from Tjek for ${dealerId}`);
    offers.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return offers;
}

/** Names of the dealer's catalogues by id, e.g. "Uge 51A". Empty if Tjek doesn't answer. */
async function fetchCatalogLabels(dealerId: string): Promise<Map<string, string>> {
  try {
    const response = await fetch(`${TJEK_API}/catalogs?dealer_ids=${dealerId}&limit=100`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return new Map();
    const catalogs = (await response.json()) as { id: string; label?: string | null }[];
    if (!Array.isArray(catalogs)) return new Map();
    return new Map(catalogs.filter((c) => c.label?.trim()).map((c) => [c.id, c.label!.trim()]));
  } catch {
    return new Map();
  }
}

/** "JULIANE FRITGÅENDE AND*" becomes "Juliane fritgående and"; normal text is left alone. */
function tidyHeading(text: string): string {
  // Catalogues mark footnotes with a trailing "*" ("Andebryst*").
  const trimmed = text.trim().replace(/\s+/g, " ").replace(/\s*\*+$/, "");
  const hasLetters = /\p{L}/u.test(trimmed);
  if (!hasLetters || trimmed !== trimmed.toLocaleUpperCase("da-DK")) return trimmed;
  const lower = trimmed.toLocaleLowerCase("da-DK");
  return lower.charAt(0).toLocaleUpperCase("da-DK") + lower.slice(1);
}

function range(value: { from: number | null; to: number | null } | null | undefined) {
  if (!value?.from) return null;
  const fmt = (n: number) => n.toLocaleString("da-DK", { maximumFractionDigits: 2 });
  return value.to && value.to !== value.from ? `${fmt(value.from)}-${fmt(value.to)}` : fmt(value.from);
}

/** "12 x 33 cl", "500 g", "400-500 g" or "4 stk". */
function formatQuantity(quantity: TjekOffer["quantity"]): string | null {
  const size = range(quantity?.size);
  const pieces = range(quantity?.pieces);
  const unit = quantity?.unit?.symbol === "pcs" ? "stk" : quantity?.unit?.symbol;
  const sizeText = size && unit && unit !== "stk" ? `${size} ${unit}` : null;
  if (pieces && pieces !== "1" && sizeText) return `${pieces} x ${sizeText}`;
  if (sizeText) return sizeText;
  if (pieces && pieces !== "1") return `${pieces} stk`;
  return null;
}

async function syncStore(store: (typeof STORES)[number]): Promise<void> {
  const attemptedAt = new Date();
  try {
    const [allOffers, catalogLabels] = await Promise.all([
      fetchStoreOffers(store.tjekDealerId, store.tjekStoreId),
      fetchCatalogLabels(store.tjekDealerId),
    ]);
    const offers = allOffers.filter((offer) => offer.heading && typeof offer.pricing?.price === "number");
    // Insert or update first, then remove what is no longer offered:
    // no transaction needed, and the old offers stay visible if something fails half-way.
    for (let start = 0; start < offers.length; start += 100) {
      const rows = offers.slice(start, start + 100).map((offer) => {
        const priceOre = Math.round((offer.pricing.price ?? 0) * 100);
        const normalOre = storeNormalOre(offer, priceOre);
        return {
        id: offer.id,
        storeId: store.id,
        heading: tidyHeading(offer.heading),
        description: (offer.description ?? "").trim().slice(0, 500),
        quantity: formatQuantity(offer.quantity),
        priceOre,
        normalOre,
        normalSource: normalOre === null ? null : "store",
        imageUrl: offer.images?.thumb ?? null,
        catalogId: offer.catalog_id ?? null,
        catalogLabel: (offer.catalog_id && catalogLabels.get(offer.catalog_id)) || null,
        runFrom: new Date(offer.run_from),
        runTill: new Date(offer.run_till),
        fetchedAt: attemptedAt,
        };
      });
      await db
        .insert(storeOffers)
        .values(rows)
        .onConflictDoUpdate({
          target: storeOffers.id,
          set: {
            storeId: sqlExcluded("store_id"),
            heading: sqlExcluded("heading"),
            description: sqlExcluded("description"),
            quantity: sqlExcluded("quantity"),
            priceOre: sqlExcluded("price_ore"),
            imageUrl: sqlExcluded("image_url"),
            catalogId: sqlExcluded("catalog_id"),
            catalogLabel: sqlExcluded("catalog_label"),
            runFrom: sqlExcluded("run_from"),
            runTill: sqlExcluded("run_till"),
            fetchedAt: sqlExcluded("fetched_at"),
            // The store's own price wins. Otherwise an earlier estimate stays, unless the price
            // changed or the store's price disappeared: then it is estimated again.
            normalOre: sql`case when excluded.normal_ore is not null then excluded.normal_ore
              when ${storeOffers.normalSource} = 'store' or ${storeOffers.priceOre} <> excluded.price_ore then null
              else ${storeOffers.normalOre} end`,
            normalSource: sql`case when excluded.normal_ore is not null then excluded.normal_source
              when ${storeOffers.normalSource} = 'store' or ${storeOffers.priceOre} <> excluded.price_ore then null
              else ${storeOffers.normalSource} end`,
          },
        });
    }
    await db
      .delete(storeOffers)
      .where(and(eq(storeOffers.storeId, store.id), lt(storeOffers.fetchedAt, attemptedAt)));
    await saveSync(store.id, { syncedAt: attemptedAt, attemptedAt, error: null });
  } catch (error) {
    console.error(`Fetching offers for ${store.name} failed:`, error);
    await saveSync(store.id, {
      attemptedAt,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * The price without the offer, in øre, when the store gives it: Tjek's before-price, Rema's
 * "Ved køb af flere end 6 stk. … er prisen (op til) 14.95", or 365discount's "Medlemsrabat: 7,05"
 * (the member price is the offer price). Null when unknown, not above the offer price, or over
 * four times it (e.g. a per-bottle price for an offer on a whole crate).
 */
export function storeNormalOre(offer: Pick<TjekOffer, "pricing" | "description">, priceOre: number): number | null {
  const kroner = (text: string | undefined) => (text ? Math.round(Number(text.replace(",", ".")) * 100) : NaN);
  const description = offer.description ?? "";
  let normal = NaN;
  if (typeof offer.pricing.pre_price === "number") normal = Math.round(offer.pricing.pre_price * 100);
  else if (/er prisen/i.test(description)) normal = kroner(/er prisen\s+(?:op til\s+)?(\d+(?:[.,]\d+)?)/i.exec(description)?.[1]);
  else if (/medlemsrabat/i.test(description)) normal = priceOre + kroner(/medlemsrabat:?\s*(\d+(?:[.,]\d+)?)/i.exec(description)?.[1]);
  return Number.isFinite(normal) && normal > priceOre && normal <= priceOre * 4 ? normal : null;
}

function sqlExcluded(column: string) {
  return sql.raw(`excluded."${column}"`);
}

async function saveSync(
  storeId: string,
  values: { syncedAt?: Date; attemptedAt: Date; error: string | null },
) {
  await db
    .insert(storeSyncs)
    .values({ storeId, ...values })
    .onConflictDoUpdate({ target: storeSyncs.storeId, set: values });
}

/**
 * Fetches offers for stores whose offers are older than 12 hours
 * (or all stores when `force` is set). Never throws. Returns whether any store was fetched.
 */
export async function refreshOffers({ force = false } = {}): Promise<boolean> {
  const syncs = await db.select().from(storeSyncs);
  const now = Date.now();
  const stale = STORES.filter((store) => {
    if (force) return true;
    const sync = syncs.find((row) => row.storeId === store.id);
    if (!sync) return true;
    if (sync.error && now - sync.attemptedAt.getTime() < RETRY_AFTER_MS) return false;
    return !sync.syncedAt || now - sync.syncedAt.getTime() > MAX_AGE_MS;
  });
  await Promise.all(stale.map(syncStore));
  return stale.length > 0;
}

/**
 * Offers that haven't ended yet, by store, then heading. These include next week's
 * catalogues, which Tjek publishes a few days early. With `validNow`, only offers
 * that can be bought in the store today.
 */
export async function getOffers({ storeId, validNow = false }: { storeId?: StoreId; validNow?: boolean } = {}): Promise<OfferDto[]> {
  const now = new Date();
  const rows = await db
    .select()
    .from(storeOffers)
    .where(
      and(
        gte(storeOffers.runTill, now),
        validNow ? lte(storeOffers.runFrom, now) : undefined,
        storeId ? eq(storeOffers.storeId, storeId) : undefined,
      ),
    )
    .orderBy(asc(storeOffers.storeId), asc(storeOffers.heading));
  return rows.map((row) => ({
    id: row.id,
    storeId: row.storeId,
    heading: row.heading,
    description: row.description,
    quantity: row.quantity,
    priceOre: row.priceOre,
    imageUrl: row.imageUrl,
    catalogId: row.catalogId,
    catalogLabel: row.catalogLabel,
    runFrom: row.runFrom.toISOString(),
    runTill: row.runTill.toISOString(),
    beforeOre: row.normalSource === "store" || row.normalSource === "estimate" ? row.normalOre : null,
    beforeEstimated: row.normalSource === "estimate",
  }));
}

export type StoreStatus = {
  storeId: string;
  syncedAt: string | null;
  error: string | null;
};

export async function getStoreStatus(): Promise<StoreStatus[]> {
  const syncs = await db.select().from(storeSyncs);
  return STORES.map((store) => {
    const sync = syncs.find((row) => row.storeId === store.id);
    return {
      storeId: store.id,
      syncedAt: sync?.syncedAt?.toISOString() ?? null,
      // Only show an error if it is newer than the last good fetch.
      error:
        sync?.error && (!sync.syncedAt || sync.attemptedAt > sync.syncedAt) ? sync.error : null,
    };
  });
}

/**
 * Offers and store status for the Tilbud page. Fetching offers clears it (the offers tag).
 * Callers check the login.
 */
export async function getCachedStorePage() {
  "use cache";
  cacheTag(TAGS.offers);
  // Ended offers drop out within the hour.
  cacheLife("hours");
  const [offers, status] = await Promise.all([getOffers(), getStoreStatus()]);
  return { offers, status };
}

/** When offers last changed (the newest successful sync), used to know when cached matches are stale. */
export async function lastOfferSync(): Promise<Date | null> {
  const [row] = await db.select({ value: max(storeSyncs.syncedAt) }).from(storeSyncs);
  return row?.value ?? null;
}

