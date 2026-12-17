import { CityApp } from "@/components/city-app";
import { residentMetadata } from "@/lib/meta";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ u?: string }> }) {
  const { u } = await searchParams;
  if (!u) return {};
  return residentMetadata(u);
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ u?: string }> }) {
  const { u } = await searchParams;
  return <CityApp initialHandle={u} />;
}
