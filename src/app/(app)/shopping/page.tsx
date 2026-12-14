import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDefaultList } from "@/lib/lists";
import { requireUser } from "@/lib/session";

/** A stable address for the default list (used by the app shortcut). */
export default function ShoppingPage() {
  return (
    <Suspense>
      <ToDefaultList />
    </Suspense>
  );
}

async function ToDefaultList(): Promise<never> {
  await requireUser();
  const list = await getDefaultList();
  redirect(list ? `/lists/${list.id}` : "/lists");
}
