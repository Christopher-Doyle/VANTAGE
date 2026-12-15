import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";

export const metadata: Metadata = { title: "Settings & privacy" };

export default function SettingsPage() {
  return <PageHeader title="Settings & privacy" />;
}
