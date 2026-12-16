import Link from "next/link";
import { Fresh } from "@/components/fresh";
import { MAX_LIST_NAME_LENGTH } from "@/lib/list-types";
import { getListsWithOpenCounts } from "@/lib/lists";
import { strings } from "@/lib/strings";
import { createList } from "./actions";
import { Suspense } from "react";
import ListsLoading from "./loading";
import { requireUser } from "@/lib/session";

/** The frame shows at once (the skeleton); the content waits for the login check. */
export default function ListsPage() {
  return (
    <Suspense fallback={<ListsLoading />}>
      <ListsContent />
    </Suspense>
  );
}

async function ListsContent() {
  await requireUser();
  const lists = await getListsWithOpenCounts();

  return (
    <div className="space-y-6">
      <Fresh />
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

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <h2 className="mb-3 font-semibold">{strings.lists.newList}</h2>
        <form action={createList} className="flex flex-wrap gap-2">
          <input
            name="name"
            required
            maxLength={MAX_LIST_NAME_LENGTH}
            placeholder={strings.lists.newListName}
            aria-label={strings.lists.newListName}
            autoComplete="off"
            className="min-w-0 flex-1 basis-40 rounded-xl border border-stone-300 px-4 py-3 text-base"
          />
          <select
            name="type"
            defaultValue="todo"
            aria-label={strings.lists.newListType}
            className="rounded-xl border border-stone-300 bg-white px-3 py-3 text-base"
          >
            <option value="shopping">{strings.lists.types.shopping}</option>
            <option value="todo">{strings.lists.types.todo}</option>
            <option value="wishlist">{strings.lists.types.wishlist}</option>
          </select>
          <button
            type="submit"
            className="rounded-xl bg-stone-900 px-4 py-3 font-medium text-white hover:bg-stone-700"
          >
            {strings.lists.create}
          </button>
        </form>
      </section>
    </div>
  );
}
