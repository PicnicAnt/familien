import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/**
 * This machine's LAN IPv4 addresses, so a phone on the same Wi-Fi can use the
 * dev server at http://<lan-ip>:3000. Only affects `next dev`.
 */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((address) => address && address.family === "IPv4" && !address.internal)
    .map((address) => address!.address);
}

const nextConfig: NextConfig = {
  // Each page's frame (headings, skeletons) is prerendered and shown at once; the family's
  // data streams in behind it, from a server cache that every change clears by tag
  // (src/lib/cache-tags.ts). Nothing private is in the prerendered frame: it is read only
  // after the login check, inside <Suspense>.
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Pages stay in the browser for 3 minutes: going back to one shows it at once, as it
    // was, and RefreshIfStale fetches it again in the background.
    staleTimes: { dynamic: 180 },
  },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  allowedDevOrigins: lanAddresses(),
  images: {
    // Offer pictures from Tjek (eTilbudsavis). Shown unoptimised, straight from their CDN.
    remotePatterns: [{ protocol: "https", hostname: "image-transformer-api.tjek.com" }],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
