import { appIconResponse } from "@/lib/app-icon";

// Rendered once at build time.
export const dynamic = "force-static";

/** iPhone home screen icon. iOS rounds the corners itself. */
export function GET() {
  return appIconResponse(180, { padding: 0.16 });
}
