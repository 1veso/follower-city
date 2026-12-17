import type { Metadata } from "next";
import { Outfit, Syne } from "next/font/google";
import { siteUrl } from "@/lib/config";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

const syne = Syne({
  subsets: ["latin"],
  variable: "--font-syne",
  weight: ["600", "700", "800"],
});

const description = "A shared 3D city where every follower gets a house generated from their handle. First come, first served, from downtown out to the suburbs.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Follower City",
    template: "%s · Follower City",
  },
  description,
  openGraph: {
    title: "Follower City",
    description,
    siteName: "Follower City",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Follower City",
    description,
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${outfit.className} ${syne.variable} antialiased`}>{children}</body>
    </html>
  );
}
