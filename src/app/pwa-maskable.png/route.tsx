import { appIconResponse } from "@/lib/app-icon";

// No request data: prerendered once at build time.

/** Android crops this to its own shape: the house stays inside the middle 80%. */
export function GET() {
  return appIconResponse(512, { padding: 0.26 });
}
