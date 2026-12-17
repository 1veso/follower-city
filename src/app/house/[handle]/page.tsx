import { CityApp } from "@/components/city-app";
import { residentMetadata } from "@/lib/meta";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return residentMetadata(decodeURIComponent(handle));
}

export default async function HousePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <CityApp initialHandle={decodeURIComponent(handle)} />;
}
