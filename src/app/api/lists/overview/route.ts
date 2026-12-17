import { NextResponse } from "next/server";
import { SHOPPING_PREVIEW } from "@/lib/list-types";
import { getListsWithOpenCounts, getShoppingOverview } from "@/lib/lists";
import { getCurrentUser } from "@/lib/session";

/**
 * Every list with its open count, and the shopping lists' first items. Polled by Lister and the
 * overview, so a change on another phone shows at once there too (the pages themselves are
 * kept in the browser for a few minutes).
 */
export async function GET() {
  if (!(await getCurrentUser())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [lists, shopping] = await Promise.all([getListsWithOpenCounts(), getShoppingOverview(SHOPPING_PREVIEW)]);
  return NextResponse.json({ lists, shopping }, { headers: { "Cache-Control": "no-store" } });
}
