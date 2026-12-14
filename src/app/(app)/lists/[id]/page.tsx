import { notFound } from "next/navigation";
import { Fresh } from "@/components/fresh";
import { getListWithItems } from "@/lib/lists";
import { ListHeader } from "./list-header";
import { ListMenuSettings } from "./list-menu-settings";
import { ListView } from "./list-view";

export default async function ListPage({ params }: PageProps<"/lists/[id]">) {
  const { id } = await params;
  const list = await getListWithItems(id);
  if (!list) notFound();

  return (
    <div className="space-y-4">
      <Fresh />
      <ListHeader
        key={`header-${list.id}`}
        listId={list.id}
        initialName={list.name}
        settings={
          <ListMenuSettings
            key={list.id}
            listId={list.id}
            initialShowInMenu={list.showInMenu}
            initialIcon={list.icon}
          />
        }
      />

      <ListView
        key={`view-${list.id}`}
        listId={list.id}
        type={list.type}
        initialItems={list.items}
        initialSuggestions={list.suggestions}
        restock={list.restock}
      />
    </div>
  );
}
