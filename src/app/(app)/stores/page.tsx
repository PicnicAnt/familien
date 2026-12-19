import { PageTitle } from "@/components/page-icons";
import { getCachedStorePage } from "@/lib/offers";
import { getBoughtItems } from "@/lib/lists";
import { Fresh } from "@/components/fresh";
import { requireUser } from "@/lib/session";
import { strings } from "@/lib/strings";
import { OfferBrowser } from "./offer-browser";
import { RefreshOffers } from "./refresh-offers";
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
  const [{ offers, status }, bought] = await Promise.all([getCachedStorePage(), getBoughtItems()]);

  return (
    <div className="space-y-4">
      <Fresh />
      <RefreshOffers />
      <div>
        <PageTitle icon="stores">{strings.stores.title}</PageTitle>
        <p className="text-sm text-stone-800">{strings.stores.intro}</p>
      </div>
      <OfferBrowser offers={offers} status={status} bought={bought} />
    </div>
  );
}
