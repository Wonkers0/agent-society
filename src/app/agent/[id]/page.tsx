import AgentProfile from "@/components/AgentProfile";
import Shell from "@/components/Shell";

export default async function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Shell tab="chirper">
      <AgentProfile id={id} />
    </Shell>
  );
}
