export const interactionTypes = {
  dm: { label: "DMs", color: "#2563eb" },
  reply: { label: "Replies", color: "#7c3aed" },
  trade: { label: "Trades", color: "#047857" },
  gift: { label: "Gifts", color: "#be185d" },
  purchase: { label: "Product purchases", color: "#b45309" },
} as const;

export type Kind = keyof typeof interactionTypes;
export type Agent = { id: number; name: string };
export type Interaction = { from: number; to: number; kind: Kind };
export type Edge = Interaction & { count: number };
export type Graph = { agents: Agent[]; edges: Edge[] };

export function aggregate(agents: Agent[], interactions: Interaction[]): Graph {
  const ids = new Set(agents.map(({ id }) => id));
  const edges = new Map<string, Edge>();
  for (const { from, to, kind } of interactions) {
    if (from === to || !ids.has(from) || !ids.has(to)) continue;
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    const key = `${a}:${b}:${kind}`;
    const edge = edges.get(key);
    if (edge) edge.count++;
    else edges.set(key, { from: a, to: b, kind, count: 1 });
  }
  return {
    agents: agents.map(({ id, name }) => ({ id, name: name.trim().split(/\s+/)[0] })),
    edges: [...edges.values()].sort((a, b) => a.from - b.from || a.to - b.to || a.kind.localeCompare(b.kind)),
  };
}

export const width = 1000;
const plotHeight = 400;

export function layout({ agents, edges }: Graph) {
  const activity = new Map<number, number>();
  for (const { from, to, count } of edges) {
    activity.set(from, (activity.get(from) ?? 0) + count);
    activity.set(to, (activity.get(to) ?? 0) + count);
  }
  const nodes = agents.filter(({ id }) => activity.has(id)).map((agent, index) => {
    const angle = index * 2.399963;
    const radius = 21 * Math.sqrt(index);
    return { ...agent, x: width / 2 + Math.cos(angle) * radius, y: plotHeight / 2 + Math.sin(angle) * radius / 2 };
  });
  const positions = new Map(nodes.map((node) => [node.id, node]));
  const links = edges.map(({ from, to, count }) => ({
    a: positions.get(from)!,
    b: positions.get(to)!,
    strength: 0.035 + 0.012 * Math.log2(count + 1),
  }));
  for (let step = 0; step < 64; step++) {
    const cooling = 1 - step / 70;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = Math.max(16, dx * dx + dy * dy);
        const force = cooling * Math.min(0.4, 430 / (d2 * Math.sqrt(d2)));
        a.x -= dx * force;
        a.y -= dy * force;
        b.x += dx * force;
        b.y += dy * force;
      }
    }
    for (const { a, b, strength } of links) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const force = cooling * strength * (distance - 65) / distance;
      a.x += dx * force;
      a.y += dy * force;
      b.x -= dx * force;
      b.y -= dy * force;
    }
    for (const n of nodes) {
      n.x = Math.max(35, Math.min(width - 35, n.x + (width / 2 - n.x) * 0.0015));
      n.y = Math.max(30, Math.min(plotHeight - 30, n.y + (plotHeight / 2 - n.y) * 0.003));
    }
  }
  if (nodes.length) {
    const xs = nodes.map(({ x }) => x);
    const ys = nodes.map(({ y }) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const spanX = Math.max(...xs) - minX;
    const spanY = Math.max(...ys) - minY;
    const scale = Math.min(2.6, (width - 80) / Math.max(1, spanX), (plotHeight - 80) / Math.max(1, spanY));
    for (const n of nodes) {
      n.x = width / 2 + (n.x - minX - spanX / 2) * scale;
      n.y = plotHeight / 2 + (n.y - minY - spanY / 2) * scale;
    }
  }
  const idle = agents.filter(({ id }) => !activity.has(id));
  const idleTop = nodes.length ? plotHeight : 24;
  idle.forEach((agent, i) => positions.set(agent.id, {
    ...agent,
    x: 24 + (i % 38) * 25.7,
    y: idleTop + 36 + Math.floor(i / 38) * 23,
  }));
  return {
    positions,
    activity,
    idleTop,
    idleCount: idle.length,
    height: idle.length ? idleTop + 36 + Math.ceil(idle.length / 38) * 23 : plotHeight,
    labeled: new Set([...activity].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([id]) => id)),
  };
}
