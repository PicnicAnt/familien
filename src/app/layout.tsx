import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { strings } from "@/lib/strings";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: strings.appName,
  description: strings.appDescription,
  applicationName: strings.appName,
  // iPhone: "Føj til hjemmeskærm" opens the app full screen, without Safari's bars.
  appleWebApp: { capable: true, title: strings.appName, statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f5f5f4",
  // Lets the bottom navigation sit above the iPhone home indicator (safe-area padding).
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="da" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-stone-100 text-stone-900">{children}</body>
    </html>
  );
}
