import Shell from "./Shell";

type Tab = Parameters<typeof Shell>[0]["tab"];

export default function PageLoading({ tab }: { tab?: Tab }) {
  return (
    <Shell tab={tab}>
      <p role="status" className="px-6 py-8 text-sm text-stone-500">Loading…</p>
    </Shell>
  );
}
