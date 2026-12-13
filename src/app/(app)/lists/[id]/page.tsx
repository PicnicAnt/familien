import Link from "next/link";
import { notFound } from "next/navigation";
import { getListWithItems } from "@/lib/lists";
import { strings } from "@/lib/strings";
import { ListHeader } from "./list-header";
import { ListView } from "./list-view";

export default async function ListPage({ params }: PageProps<"/lists/[id]">) {
  const { id } = await params;
  const list = await getListWithItems(id);
  if (!list) notFound();

  return (
    <div className="space-y-4">
      <div>
        <Link href="/lists" className="text-sm text-stone-500 hover:text-stone-900">
          ← {strings.lists.back}
        </Link>
        <div className="mt-2">
          <ListHeader key={list.id} listId={list.id} initialName={list.name} />
        </div>
      </div>

      <ListView
        key={list.id}
        listId={list.id}
        type={list.type} initialItems={list.items}
        initialSuggestions={list.suggestions}
      />
    </div>
  );
}
