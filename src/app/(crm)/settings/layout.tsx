import { PageHeader } from "@/components/ui";
import { SettingsTabs } from "@/components/SettingsTabs";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Settings" subtitle="Your account, connections and how the CRM is set up." />
      <SettingsTabs />
      {children}
    </>
  );
}
