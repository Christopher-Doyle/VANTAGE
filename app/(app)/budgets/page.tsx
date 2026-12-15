import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";

export const metadata: Metadata = { title: "Budgets" };

export default function BudgetsPage() {
  return <PageHeader title="Budgets" />;
}
