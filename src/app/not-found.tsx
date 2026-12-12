import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto mt-24 max-w-md text-center">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="mt-2 text-gray-600">This record or page doesn&apos;t exist.</p>
      <Link href="/" className="mt-4 inline-block font-semibold text-indigo-600">Back to dashboard</Link>
    </div>
  );
}
