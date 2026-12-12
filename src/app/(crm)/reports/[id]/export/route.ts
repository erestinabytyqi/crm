import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAccess } from "@/lib/permissions";
import { runReport, visibleReportsWhere } from "@/lib/reports";

/** Downloads a report as CSV (opens in Excel). Same access rules as the page. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess();
  if (!access) return new NextResponse("Sign in first", { status: 401 });
  const { id } = await params;
  const report = await db.report.findFirst({ where: { id, ...visibleReportsWhere(access) } });
  if (!report) return new NextResponse("Not found", { status: 404 });
  const result = await runReport(access, report);
  if (!result) return new NextResponse("No access", { status: 403 });

  // Quote every cell; a leading = + - @ is prefixed so Excel never runs it as a formula.
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const csv = [result.columns.map((c) => cell(c.label)).join(","), ...result.rows.map((r) => r.cells.map(cell).join(","))].join("\r\n");
  const file = report.name.replace(/[^\w\- ]+/g, "").trim() || "report";
  return new NextResponse(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}.csv"`,
    },
  });
}
