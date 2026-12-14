import { appIconResponse } from "@/lib/app-icon";

// Rendered once at build time.
export const dynamic = "force-static";

export function GET() {
  return appIconResponse(512);
}
