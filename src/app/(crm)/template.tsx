// A template re-mounts on every navigation, so the page fade-in replays each time.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-page flex flex-col gap-5">{children}</div>;
}
