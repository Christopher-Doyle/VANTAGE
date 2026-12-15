import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";

export const metadata: Metadata = { title: "Forecast" };

export default function ForecastPage() {
  return <PageHeader title="Forecast" />;
}
