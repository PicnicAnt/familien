import type { Metadata } from "next";
import { Suspense } from "react";
import { Bone } from "@/components/skeleton";
import { getGuestHash, getSharedList, toPublicItems } from "@/lib/shared-lists";
import { strings } from "@/lib/strings";
import { pageToday } from "@/lib/clock";
import { SharedListView } from "./shared-list-view";
import { SharedPlanView } from "./shared-plan-view";

export const metadata: Metadata = {
  title: strings.appName,
  // Shared links are private to whoever got them.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * A list shared with a link (/del/<token>). Public: no login (see `authorized` in src/auth.ts),
 * no family data and no menu, only this list. Read-only, except reserving wishes on a wish list and taking tasks on a plan.
 */
export default function SharedListPage({ params }: PageProps<"/del/[token]">) {
  return (
    <main className="mx-auto min-h-screen w-full max-w-xl px-4 py-8">
      <Suspense fallback={<SharedListLoading />}>
        <SharedList params={params} />
      </Suspense>
    </main>
  );
}

async function SharedList({ params }: Pick<PageProps<"/del/[token]">, "params">) {
  const { token } = await params;
  const list = await getSharedList(token);
  if (!list) {
    return (
      <div className="space-y-2 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200">
        <h1 className="text-xl font-semibold">{strings.shared.goneTitle}</h1>
        <p className="text-stone-600">{strings.shared.gone}</p>
      </div>
    );
  }
  const items = toPublicItems(list.items, await getGuestHash());
  if (list.type === "plan") {
    return <SharedPlanView token={token} name={list.name} eventDate={list.eventDate} today={await pageToday()} items={items} />;
  }
  return <SharedListView token={token} name={list.name} type={list.type} items={items} />;
}

function SharedListLoading() {
  return (
    <div className="space-y-4">
      <Bone className="h-8 w-48" />
      <Bone className="h-48 w-full rounded-2xl" />
    </div>
  );
}
