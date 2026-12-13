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
};

export const viewport: Viewport = {
  themeColor: "#f5f5f4",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="da" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-stone-100 text-stone-900">{children}</body>
    </html>
  );
}
