import { PageTitle } from "@/components/page-icons";
import { Fresh } from "@/components/fresh";
import { LIST_TYPE_ICON, MAX_LIST_NAME_LENGTH, type ListType } from "@/lib/list-types";
import { ListIcon } from "@/components/list-icons";
import { Select } from "@/components/select";
import { getListsWithOpenCounts } from "@/lib/lists";
import { strings } from "@/lib/strings";
import { createList } from "./actions";
import { Suspense } from "react";
import { ListRows } from "./list-rows";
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
      <PageTitle icon={<ListIcon icon="list" size={26} />}>{strings.lists.title}</PageTitle>

      <ListRows initial={lists} />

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
          <Select<ListType>
            name="type"
            defaultValue="todo"
            aria-label={strings.lists.newListType}
            options={(["shopping", "todo", "wishlist", "inventory", "plan"] as const).map((type) => ({
              value: type,
              label: strings.lists.types[type],
              icon: <ListIcon icon={LIST_TYPE_ICON[type]} size={18} />,
            }))}
            className="rounded-xl border border-stone-300 bg-white px-3 py-3 text-base"
          />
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
