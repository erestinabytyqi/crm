import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { SetupForm } from "@/components/AuthForms";
import { db } from "@/lib/db";

export default async function SetupPage() {
  if ((await db.user.count()) > 0) redirect("/login");
  return (
    <AuthCard title="Welcome" subtitle="Create the first account. It becomes the administrator at the top of the hierarchy.">
      <SetupForm needsToken={Boolean(process.env.SETUP_TOKEN)} />
    </AuthCard>
  );
}
