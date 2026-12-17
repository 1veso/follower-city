import { ImageResponse } from "next/og";
import { cityCard } from "@/lib/og-card";

export const runtime = "nodejs";
export const alt = "Follower City";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(cityCard("Follower City", "Every follower gets a house in one shared skyline.", "follower-city"), size);
}
