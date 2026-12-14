import { notFound } from "next/navigation";
import { getListLinks, getListWithItems } from "@/lib/lists";
import { ListHeader } from "./list-header";
import { ListMenuSettings } from "./list-menu-settings";
import { ListSwitcher } from "./list-switcher";
import { ListView } from "./list-view";

export default async function ListPage({ params }: PageProps<"/lists/[id]">) {
  const { id } = await params;
  const [list, lists] = await Promise.all([getListWithItems(id), getListLinks()]);
  if (!list) notFound();

  return (
    <div className="space-y-4">
      <ListSwitcher lists={lists} currentId={list.id} />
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
