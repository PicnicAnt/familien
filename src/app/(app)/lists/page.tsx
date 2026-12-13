import Link from "next/link";
import { getListsWithOpenCounts } from "@/lib/lists";
import { strings } from "@/lib/strings";

export default async function ListsPage() {
  const lists = await getListsWithOpenCounts();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{strings.lists.title}</h1>

      {lists.length === 0 ? (
        <p className="text-stone-500">{strings.lists.empty}</p>
      ) : (
        <ul className="space-y-2">
          {lists.map((list) => (
            <li key={list.id}>
              <Link
                href={`/lists/${list.id}`}
                className="flex items-center justify-between rounded-2xl bg-white px-5 py-4 shadow-sm ring-1 ring-stone-200 hover:bg-stone-50"
              >
                <div>
                  <p className="font-medium">{list.name}</p>
                  <p className="text-xs text-stone-500">{strings.lists.types[list.type]}</p>
                </div>
                <span className="text-sm text-stone-500">
                  {strings.lists.openItems(list.openCount)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
