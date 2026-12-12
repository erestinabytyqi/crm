import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { VerifyForm } from "@/components/AuthForms";
import { pendingSession } from "@/lib/auth";

export default async function VerifyPage() {
  if (!(await pendingSession())) redirect("/login");
  return (
    <AuthCard title="Two-step verification" subtitle="Enter the code from your authenticator app.">
      <VerifyForm />
    </AuthCard>
  );
}
