import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";

export const metadata: Metadata = { title: "Import statement" };

export default function ImportPage() {
  return <PageHeader title="Import statement" />;
}
