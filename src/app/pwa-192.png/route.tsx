import { appIconResponse } from "@/lib/app-icon";

// No request data: prerendered once at build time.

export function GET() {
  return appIconResponse(192);
}
