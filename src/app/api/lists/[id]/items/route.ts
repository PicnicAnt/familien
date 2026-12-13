import { NextResponse } from "next/server";
import { listExists, queryListItems } from "@/lib/lists";
import { getCurrentUser } from "@/lib/session";

/** Current items of a list. Polled by the list page so changes from other phones show up. */
export async function GET(_request: Request, { params }: RouteContext<"/api/lists/[id]/items">) {
  if (!(await getCurrentUser())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  // Also catches a list that was deleted on another phone.
  if (!(await listExists(id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json(
    { items: await queryListItems(id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
