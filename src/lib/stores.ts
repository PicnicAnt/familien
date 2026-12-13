/** The grocery stores whose offers the app follows. Offers come from Tjek (eTilbudsavis). */
export const STORES = [
  { id: "rema", name: "Rema 1000", tjekDealerId: "11deC", color: "#1e3a8a" },
  { id: "netto", name: "Netto", tjekDealerId: "9ba51", color: "#ca8a04" },
  { id: "365", name: "365discount", tjekDealerId: "DWZE1w", color: "#dc2626" },
  { id: "meny", name: "Meny", tjekDealerId: "267e1m", color: "#15803d" },
] as const;

export type StoreId = (typeof STORES)[number]["id"];

export const storeName = (id: string) => STORES.find((store) => store.id === id)?.name ?? id;
export const storeColor = (id: string) =>
  STORES.find((store) => store.id === id)?.color ?? "#57534e";

/** Plain JSON shape of one offer, shared with the client. */
export type OfferDto = {
  id: string;
  storeId: string;
  heading: string;
  description: string;
  quantity: string | null;
  /** In øre, to avoid floating point. */
  priceOre: number;
  imageUrl: string | null;
  runFrom: string;
  runTill: string;
};

const kroner = new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK" });
export const formatPrice = (ore: number) => kroner.format(ore / 100);
