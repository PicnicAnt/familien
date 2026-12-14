import { getCachedStorePage, lastOfferSync, refreshOffers } from "@/lib/offers";
import { Fresh } from "@/components/fresh";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { OfferBrowser } from "./offer-browser";
import { Suspense } from "react";
import StoresLoading from "./loading";

/** The frame shows at once (the skeleton); the content waits for the login check. */
export default function StoresPage() {
  return (
    <Suspense fallback={<StoresLoading />}>
      <StoresContent />
    </Suspense>
  );
}

async function StoresContent() {
  await requireUser();
  // Offers older than 12 hours are fetched again (a few seconds, about twice a day).
  await refreshOffers();
  const { offers, status } = await getCachedStorePage((await lastOfferSync())?.toISOString() ?? null);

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
