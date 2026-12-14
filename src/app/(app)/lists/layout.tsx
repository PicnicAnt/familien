import { getListLinks } from "@/lib/lists";
import { ListSwitcher } from "./list-switcher";

/** The row of lists stays while moving between lists; only the list below loads. */
export default async function ListsLayout({ children }: LayoutProps<"/lists">) {
  const lists = await getListLinks();
  return (
    <div className="space-y-4">
      <ListSwitcher lists={lists} />
      {children}
    </div>
  );
}
