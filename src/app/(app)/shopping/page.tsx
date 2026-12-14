import { redirect } from "next/navigation";
import { getDefaultList } from "@/lib/lists";

/** A stable address for the default list (used by the app shortcut). */
export default async function ShoppingPage() {
  const list = await getDefaultList();
  redirect(list ? `/lists/${list.id}` : "/lists");
}
