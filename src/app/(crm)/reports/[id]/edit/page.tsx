import { notFound, redirect } from "next/navigation";
import { ReportBuilder } from "@/components/ReportForms";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/permissions";
import { allowedRelated, defOf, reportCatalog } from "@/lib/reports";

export default async function EditReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireAccess();
  const report = await db.report.findUnique({ where: { id } });
  if (!report) notFound();
  if (report.ownerId !== access.userId) redirect(`/reports/${id}`);
  const def = defOf(report);
  def.related = allowedRelated(access, def.object, def.related);
  const catalog = await reportCatalog(def.object, def.related);
  return <ReportBuilder id={id} initial={def} initialCatalog={catalog} />;
}
