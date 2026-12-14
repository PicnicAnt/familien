import { getOffers, getStoreStatus, refreshOffers } from "@/lib/offers";
import { Fresh } from "@/components/fresh";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { OfferBrowser } from "./offer-browser";

export default async function StoresPage() {
  await requireUser();
  // Offers older than 12 hours are fetched again (a few seconds, about twice a day).
  await refreshOffers();
  const [offers, status] = await Promise.all([getOffers(), getStoreStatus()]);

  return (
    <div className="space-y-4">
      <Fresh />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{strings.stores.title}</h1>
        <p className="text-sm text-stone-500">{strings.stores.intro}</p>
      </div>
      <OfferBrowser offers={offers} status={status} />
    </div>
  );
}
