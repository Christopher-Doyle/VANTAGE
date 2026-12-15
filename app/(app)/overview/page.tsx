import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return <PageHeader title="Overview" />;
}
