import { notFound } from "next/navigation";
import { AdminApp } from "@/components/admin-app";
import { adminConfigured } from "@/lib/admin-auth";
import { xAuthConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  if (!adminConfigured() && !xAuthConfigured()) notFound();
  return <AdminApp />;
}
