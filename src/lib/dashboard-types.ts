import type { ChartKind, ReportResult } from "./report-types";

/** One tile on a dashboard: a saved report shown as a chart, a number or a short table. */
export type Widget = {
  id: string;
  reportId: string;
  display: "chart" | "metric" | "table";
  chart?: Exclude<ChartKind, "table">; // overrides the report's own chart type
  size: "s" | "m" | "l" | "xl"; // 1/3, 1/2, 2/3, full width
  title?: string;
};

export type WidgetData = {
  widget: Widget;
  reportName: string;
  objectLabel: string;
  groupLabel: string | null;
  chart: ChartKind;
  result: ReportResult | null; // null = this person can't see the report's data
  missing?: boolean; // the report was deleted
};

export const SIZE_SPAN: Record<Widget["size"], string> = {
  s: "lg:col-span-4",
  m: "lg:col-span-6",
  l: "lg:col-span-8",
  xl: "lg:col-span-12",
};

export const SIZE_LABEL: Record<Widget["size"], string> = { s: "Small", m: "Half", l: "Large", xl: "Full width" };

export function cleanWidgets(input: unknown): Widget[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((w) => w && typeof w === "object" && typeof (w as Widget).reportId === "string")
    .slice(0, 30)
    .map((w) => {
      const x = w as Widget;
      return {
        id: typeof x.id === "string" && x.id ? x.id.slice(0, 40) : Math.random().toString(36).slice(2, 10),
        reportId: x.reportId.slice(0, 40),
        display: x.display === "metric" || x.display === "table" ? x.display : "chart",
        chart: x.chart === "bar" || x.chart === "pie" || x.chart === "line" ? x.chart : undefined,
        size: x.size === "s" || x.size === "l" || x.size === "xl" ? x.size : "m",
        title: typeof x.title === "string" && x.title.trim() ? x.title.trim().slice(0, 80) : undefined,
      };
    });
}
