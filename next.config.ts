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
  // Cache Components is off: every page is per-user and dynamic, so the
  // classic rendering model is simpler here. Revisit if caching becomes useful.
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
