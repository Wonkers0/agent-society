type Name = { id: string | number; name: string; handle?: string };

export function disambiguateNames(agents: Name[]): Map<string, string> {
  const byId = new Map(agents.map((agent) => [String(agent.id), agent]));
  const counts = new Map<string, number>();
  for (const { name } of byId.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  return new Map([...byId].map(([id, { name, handle }]) => [
    id,
    (counts.get(name) ?? 0) > 1 ? `${name} (${handle ? `@${handle}` : `#${id}`})` : name,
  ]));
}
