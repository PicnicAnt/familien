"use server";

import { revalidatePath } from "next/cache";
import { refreshOffers } from "@/lib/offers";
import { requireUser } from "@/lib/session";

/** Fetches all stores' offers again, ignoring the 12-hour cache. */
export async function refreshAllOffers(): Promise<void> {
  await requireUser();
  await refreshOffers({ force: true });
  revalidatePath("/stores");
}
