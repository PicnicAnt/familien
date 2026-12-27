import { notFound } from "next/navigation";
import { Fresh } from "@/components/fresh";
import { getListWithItems } from "@/lib/lists";
import { ListHeader } from "./list-header";
import { ListMenuSettings } from "./list-menu-settings";
import { ListShareSettings } from "./list-share-settings";
import { ListView } from "./list-view";
import { PlanView } from "./plan-view";
import { getFamilyMembers } from "@/lib/family";
import { pageToday } from "@/lib/clock";
import { Suspense } from "react";
import ListLoading from "./loading";
import { requireUser } from "@/lib/session";

/** The frame shows at once (the skeleton); the content waits for the login check. */
export default function ListPage({ params }: PageProps<"/lists/[id]">) {
  return (
    <Suspense fallback={<ListLoading />}>
      <ListContent params={params} />
    </Suspense>
  );
}

async function ListContent({ params }: Pick<PageProps<"/lists/[id]">, "params">) {
  await requireUser();
  const { id } = await params;
  const list = await getListWithItems(id);
  if (!list) notFound();
  const isPlan = list.type === "plan";
  const [family, today] = isPlan ? await Promise.all([getFamilyMembers(), pageToday()]) : [[], ""];

  return (
    <div className="space-y-4">
      <Fresh />
      <ListHeader
        key={`header-${list.id}`}
        listId={list.id}
        initialName={list.name}
        icon={list.icon}
        settings={
          <>
            <ListMenuSettings
              key={list.id}
              listId={list.id}
              initialShowInMenu={list.showInMenu}
              initialIcon={list.icon}
            />
            <ListShareSettings
              key={`share-${list.id}`}
              listId={list.id}
              type={list.type}
              initialToken={list.shareToken}
            />
          </>
        }
      />

      {isPlan ? (
      <PlanView
        key={`plan-${list.id}`}
        listId={list.id}
        initialItems={list.items}
        eventDate={list.eventDate}
        today={today}
        members={family.map(({ name, color }) => ({ name, color }))}
        shareToken={list.shareToken}
      />
      ) : (
      <ListView
        key={`view-${list.id}`}
        listId={list.id}
        type={list.type}
        initialItems={list.items}
        initialSuggestions={list.suggestions}
        restock={list.restock}
        shareToken={list.shareToken}
      />
      )}
    </div>
  );
}
