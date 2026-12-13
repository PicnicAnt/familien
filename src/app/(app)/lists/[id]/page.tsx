import Link from "next/link";
import { notFound } from "next/navigation";
import { getListWithItems } from "@/lib/lists";
import { strings } from "@/lib/strings";

export default async function ListPage({ params }: PageProps<"/lists/[id]">) {
  const { id } = await params;
  const list = await getListWithItems(id);
  if (!list) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/lists" className="text-sm text-stone-500 hover:text-stone-900">
          ← {strings.lists.back}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{list.name}</h1>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        {list.items.length === 0 ? (
          <p className="text-sm text-stone-500">{strings.lists.noItems}</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {list.items.map((item) => (
              <li
                key={item.id}
                className={`py-2 ${item.isDone ? "text-stone-400 line-through" : ""}`}
              >
                {item.text}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-stone-400">{strings.lists.editingComingSoon}</p>
      </div>
    </div>
  );
}
