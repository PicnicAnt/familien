import { NextResponse } from "next/server";
import { todayIso } from "@/lib/dates";
import { PLAN_PREVIEW, SHOPPING_PREVIEW } from "@/lib/list-types";
import { getListsWithOpenCounts, getShoppingOverview, getUpcomingPlans } from "@/lib/lists";
import { getCurrentUser } from "@/lib/session";

/**
 * Every list with its open count, the shopping lists' first items and the plans coming up. Polled by Lister and the
 * overview, so a change on another phone shows at once there too (the pages themselves are
 * kept in the browser for a few minutes).
 */
export async function GET() {
  if (!(await getCurrentUser())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [lists, shopping, plans] = await Promise.all([
    getListsWithOpenCounts(),
    getShoppingOverview(SHOPPING_PREVIEW),
    getUpcomingPlans(todayIso(), PLAN_PREVIEW),
  ]);
  return NextResponse.json({ lists, shopping, plans }, { headers: { "Cache-Control": "no-store" } });
}
