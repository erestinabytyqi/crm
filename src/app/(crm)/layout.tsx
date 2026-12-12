import { redirect } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/TopBar";
import { OpenRecordsBar } from "@/components/OpenRecords";
import { getCurrentUser } from "@/lib/auth";
import { Toaster } from "@/components/Toast";

// `modal` is the @modal slot: "New …" forms opened from inside the app appear there, over the current page.
export default async function CrmLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar userName={user.name} userId={user.id} />
      <Suspense fallback={null}>
        <OpenRecordsBar />
      </Suspense>
      {user.mustChangePassword && (
        <div role="alert" className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 sm:px-9 text-center text-sm text-amber-900">
          You&apos;re using a temporary password. <a href="/settings/security" className="font-semibold underline">Choose your own now</a>.
        </div>
      )}
      <main className="flex w-full flex-col gap-5 px-4 pt-6 pb-10 sm:px-6 lg:px-9">{children}</main>
      {modal}
      <Toaster />
    </div>
  );
}
