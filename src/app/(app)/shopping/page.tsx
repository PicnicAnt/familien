import { redirect } from "next/navigation";
import { getMainShoppingListId } from "@/lib/lists";

/** A stable address for the shopping list (used by the app shortcut): opens the main one. */
export default async function ShoppingPage() {
  const id = await getMainShoppingListId();
  redirect(id ? `/lists/${id}` : "/lists");
}
