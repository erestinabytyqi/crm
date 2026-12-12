import { SecurityPanel } from "@/components/SecurityPanel";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireAccess } from "@/lib/permissions";

export default async function SecurityPage() {
  const user = await requireUser();
  const access = await requireAccess();
  const logs = await db.auditLog.findMany({
    where: access.manageUsers ? {} : { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { user: { select: { name: true } } },
  });

  return (
    <div className="flex flex-wrap items-start gap-5">
      <SecurityPanel twoStepOn={user.totpEnabled} mustChange={user.mustChangePassword} />
      <section className="min-w-0 flex-[1_1_420px] overflow-hidden rounded-xl border border-gray-200 bg-white">
        <h2 className="px-5 pt-5 pb-3 text-base font-semibold">{access.manageUsers ? "Security log (everyone)" : "Your security log"}</h2>
        <table className="crm-table">
          <thead>
            <tr>
              <th scope="col" style={{ width: "30%" }}>When</th>
              <th scope="col" style={{ width: "25%" }}>Who</th>
              <th scope="col" style={{ width: "45%" }}>What</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="text-gray-500">{l.createdAt.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td>
                <td>{l.user?.name ?? "—"}</td>
                <td>{l.action.replace(/[._]/g, " ")}{l.detail ? <span className="text-gray-500"> · {l.detail}</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
