// Shown instantly while a page loads its data.
export default function Loading() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-2">
          <div className="skeleton h-7 w-48" />
          <div className="skeleton h-4 w-80" />
        </div>
        <div className="skeleton h-11 w-36" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24" />)}
      </div>
      <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4">
        {Array.from({ length: 7 }).map((_, i) => <div key={i} className="skeleton h-10" />)}
      </div>
    </div>
  );
}
