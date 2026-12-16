import type { Metadata, Viewport } from "next";
import { Outfit, Quicksand } from "next/font/google";
import { strings } from "@/lib/strings";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"] });
const quicksand = Quicksand({ variable: "--font-quicksand", subsets: ["latin"], weight: ["600", "700"] });

export const metadata: Metadata = {
  title: strings.appName,
  description: strings.appDescription,
  applicationName: strings.appName,
  // iPhone: "Føj til hjemmeskærm" opens the app full screen, without Safari's bars.
  appleWebApp: { capable: true, title: strings.appName, statusBarStyle: "black-translucent" },
  icons: { apple: "/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0d1830",
  // Lets the bottom navigation sit above the iPhone home indicator (safe-area padding).
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="da" className={`${outfit.variable} ${quicksand.variable} h-full antialiased`}>
      <body className="min-h-full bg-night text-stone-900">
        {/* The rainbow of AI icons (.ai-icon in globals.css), in the 20×20 space the icons use. */}
        <svg aria-hidden width="0" height="0" className="absolute">
          <defs>
            <linearGradient id="ai-rainbow" gradientUnits="userSpaceOnUse" x1="2" y1="2" x2="18" y2="18">
              <stop offset="0" stopColor="#ff6b8a" />
              <stop offset="0.25" stopColor="#ffb86b" />
              <stop offset="0.45" stopColor="#ffe66b" />
              <stop offset="0.65" stopColor="#7ee0c3" />
              <stop offset="0.82" stopColor="#6bb8ff" />
              <stop offset="1" stopColor="#b48cff" />
            </linearGradient>
          </defs>
        </svg>
        {children}
      </body>
    </html>
  );
}
