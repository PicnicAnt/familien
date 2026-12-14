import type { MetadataRoute } from "next";
import { strings } from "@/lib/strings";

/** Makes the app installable ("Føj til hjemmeskærm" / "Installer app"). Served at /manifest.webmanifest. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: strings.appName,
    short_name: strings.appName,
    description: strings.appDescription,
    lang: "da",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f5f5f4",
    theme_color: "#f5f5f4",
    icons: [
      { src: "/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the app icon on Android to jump straight to these.
    shortcuts: [
      { name: strings.nav.shopping, url: "/shopping" },
      { name: strings.nav.calendar, url: "/calendar" },
      { name: strings.nav.meals, url: "/meals" },
      { name: strings.nav.stores, url: "/stores" },
    ],
  };
}
