import { db } from "@/lib/db";
import { AccountSettingsForm } from "@/components/AccountSettingsForm";
import { requireAccess } from "@/lib/permissions";
import { NoAccess } from "@/components/NoAccess";

export default async function AccountSettingsPage() {
  const access = await requireAccess();
  if (!access.manageSettings) return <NoAccess what="account settings (needs Manage settings)" />;
  const setting = await db.setting.findUnique({ where: { key: "account" } });
  return <AccountSettingsForm values={(setting?.value ?? {}) as unknown as Record<string, string>} />;
}
