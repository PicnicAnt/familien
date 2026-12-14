import { Suspense } from "react";
import { getListLinks } from "@/lib/lists";
import { requireUser } from "@/lib/session";
import { ListSwitcher } from "./list-switcher";

/** The row of lists stays while moving between lists; only the list below loads. */
export default function ListsLayout({ children }: LayoutProps<"/lists">) {
  return (
    <div className="space-y-4">
      {/* The placeholder needs the address (it shows only on a list), so it waits for it too. */}
      <Suspense
        fallback={
          <Suspense>
            <ListSwitcher lists={null} />
          </Suspense>
        }
      >
        <Switcher />
      </Suspense>
      {children}
    </div>
  );
}

async function Switcher() {
  await requireUser();
  return <ListSwitcher lists={await getListLinks()} />;
}
