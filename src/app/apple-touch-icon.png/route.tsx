import { appIconResponse } from "@/lib/app-icon";

// No request data: prerendered once at build time.

/** iPhone home screen icon. iOS rounds the corners itself. */
export function GET() {
  return appIconResponse(180, { padding: 0.16 });
}
