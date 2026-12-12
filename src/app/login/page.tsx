import { redirect } from "next/navigation";
import { AuthCard } from "@/components/AuthCard";
import { LoginForm } from "@/components/AuthForms";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function LoginPage() {
  if ((await db.user.count()) === 0) redirect("/setup");
  if (await getCurrentUser()) redirect("/");
  return (
    <AuthCard title="Sign in">
      <LoginForm />
    </AuthCard>
  );
}
