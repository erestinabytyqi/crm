import "server-only";
import { db } from "./db";
import { cleanWidgets, type Widget, type WidgetData } from "./dashboard-types";
import type { Access } from "./permissions";
import { OBJECT_LABEL } from "./report-types";
import { allowedRelated, defOf, reportCatalog, runReportDef, visibleReportsWhere } from "./reports";

/** Dashboards you can open: your own, plus shared ones. */
export function visibleDashboardsWhere(access: Access) {
  return { OR: [{ ownerId: access.userId }, { shared: true }] };
}

/**
 * Runs the report behind each tile for this person. On a shared dashboard the tiles show,
 * but every number only counts the records the viewer is allowed to see.
 */
export async function widgetData(access: Access, widgets: Widget[], dashboardShared: boolean): Promise<WidgetData[]> {
  const ids = [...new Set(widgets.map((w) => w.reportId))];
  const reports = await db.report.findMany({
    where: dashboardShared ? { id: { in: ids } } : { id: { in: ids }, ...visibleReportsWhere(access) },
  });
  const byId = new Map(reports.map((r) => [r.id, r]));
  return Promise.all(
    widgets.map(async (widget): Promise<WidgetData> => {
      const report = byId.get(widget.reportId);
      if (!report) return { widget, reportName: "Report not found", objectLabel: "", groupLabel: null, chart: "table", result: null, missing: true };
      const def = defOf(report);
      const [result, catalog] = await Promise.all([runReportDef(access, def, { previewRows: 8 }), reportCatalog(def.object, allowedRelated(access, def.object, def.related))]);
      return {
        widget,
        reportName: report.name,
        objectLabel: OBJECT_LABEL[def.object],
        groupLabel: def.groupBy ? catalog.find((f) => f.key === def.groupBy)?.label ?? null : null,
        chart: def.chart,
        result: result ? JSON.parse(JSON.stringify(result)) : null,
      };
    }),
  );
}

export async function loadDashboard(access: Access, id: string) {
  const d = await db.dashboard.findFirst({ where: { id, ...visibleDashboardsWhere(access) }, include: { owner: { select: { name: true } } } });
  if (!d) return null;
  return { ...d, widgets: cleanWidgets(d.widgets) };
}

/** Reports that can be added as tiles. */
export function pickableReports(access: Access) {
  return db.report.findMany({ where: visibleReportsWhere(access), select: { id: true, name: true, folder: true, object: true, groupBy: true }, orderBy: { name: "asc" } });
}
