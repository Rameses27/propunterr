import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Punterr — Football model",
  description:
    "Precomputed football predictions, bookmaker prices and honest accuracy tracking across the world's leagues.",
  applicationName: "Punterr",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0a110e",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
