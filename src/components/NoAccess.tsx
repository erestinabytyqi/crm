export function NoAccess({ what }: { what: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border border-gray-200 bg-white p-6 text-center">
      <h1 className="text-lg font-bold">No access</h1>
      <p className="mt-1 text-sm text-gray-600">Your permission sets don&apos;t include {what}. Ask an admin to add it.</p>
    </div>
  );
}
