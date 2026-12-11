export const interactionTypes = {
  dm: { label: "DMs", color: "#2563eb" },
  reply: { label: "Replies", color: "#7c3aed" },
  hunt: { label: "Hunt partners", color: "#0e7490" },
  ingredientGift: { label: "Ingredient gifts", color: "#4d7c0f" },
  offer: { label: "Named offers", color: "#475569" },
  trade: { label: "Settled named trades", color: "#047857" },
  gift: { label: "Food & coin gifts", color: "#be185d" },
  purchase: { label: "Product purchases", color: "#b45309" },
} as const;

export type Kind = keyof typeof interactionTypes;
export type ConnectionFilter = Kind | "all";
export const defaultFilter: ConnectionFilter = "gift";
export type Agent = { id: number; name: string };
export type Interaction = { from: number; to: number; kind: Kind };
export type Edge = Interaction & { count: number };
export type Graph = { agentCount: number; agents: Agent[]; edges: Edge[] };
export type Hunt = { members: { agent_id: number }[] };

export function huntInteractions(hunts: Hunt[], limit: number): Interaction[] {
  const interactions: Interaction[] = [];
  for (const { members } of hunts) {
    const ids = [...new Set(members.map(({ agent_id }) => agent_id))].sort((a, b) => a - b);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        if (interactions.length >= limit) return interactions;
        interactions.push({ from: ids[i], to: ids[j], kind: "hunt" });
      }
    }
  }
  return interactions;
}

export function aggregate(agents: Agent[], interactions: Interaction[], agentCount = agents.length): Graph {
  const ids = new Set(agents.map(({ id }) => id));
  const edges = new Map<string, Edge>();
  const connected = new Set<number>();
  for (const { from, to, kind } of interactions) {
    if (from === to || !ids.has(from) || !ids.has(to)) continue;
    connected.add(from);
    connected.add(to);
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    const key = `${a}:${b}:${kind}`;
    const edge = edges.get(key);
    if (edge) edge.count++;
    else edges.set(key, { from: a, to: b, kind, count: 1 });
  }
  return {
    agentCount: Math.max(agentCount, connected.size),
    agents: agents.filter(({ id }) => connected.has(id)).sort((a, b) => a.id - b.id)
      .map(({ id, name }) => ({ id, name: name.trim().split(/\s+/)[0] })),
    edges: [...edges.values()].sort((a, b) => a.from - b.from || a.to - b.to || a.kind.localeCompare(b.kind)),
  };
}

export function filterGraph(graph: Graph, filter: ConnectionFilter): Graph {
  if (filter === "all") return graph;
  const edges = graph.edges.filter(({ kind }) => kind === filter);
  const connected = new Set(edges.flatMap(({ from, to }) => [from, to]));
  return { ...graph, edges, agents: graph.agents.filter(({ id }) => connected.has(id)) };
}

export const width = 1000;
const plotHeight = 400;
const steps = 32;
const margin = 30;
const maxDrift = 36;
const hubLabelLimit = 5;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
type Position = Agent & { x: number; y: number };
type Layout = {
  positions: Map<number, Position>;
  activity: Map<number, number>;
  topology: string;
  height: number;
  labeled: Set<number>;
};

function visibleLabels(positions: Map<number, Position>, ranked: number[]) {
  const boxes: { x: number; y: number; halfWidth: number }[] = [];
  const labeled = new Set<number>();
  for (const id of ranked) {
    const { x, y, name } = positions.get(id)!;
    const halfWidth = name.length * 3 + 4;
    if (boxes.some((box) => Math.abs(box.y - y) < 20 && Math.abs(box.x - x) < box.halfWidth + halfWidth)) continue;
    boxes.push({ x, y, halfWidth });
    labeled.add(id);
    if (labeled.size === hubLabelLimit) break;
  }
  return labeled;
}

export function layout({ agents, edges }: Graph, previous?: Layout): Layout {
  const activity = new Map<number, number>();
  const degree = new Map<number, number>();
  const pairs = new Map<string, [number, number]>();
  for (const { from, to, count } of edges) {
    activity.set(from, (activity.get(from) ?? 0) + count);
    activity.set(to, (activity.get(to) ?? 0) + count);
    const key = `${from}:${to}`;
    if (pairs.has(key)) continue;
    pairs.set(key, [from, to]);
    degree.set(from, (degree.get(from) ?? 0) + 1);
    degree.set(to, (degree.get(to) ?? 0) + 1);
  }
  const topology = [...pairs.keys()].join(";");
  const ranked = [...degree.keys()].sort((a, b) =>
    degree.get(b)! - degree.get(a)! || activity.get(b)! - activity.get(a)! || a - b,
  );
  const result = (positions: Map<number, Position>) => ({
    topology, activity, height: plotHeight, labeled: visibleLabels(positions, ranked), positions,
  });
  if (previous?.topology === topology) {
    const positions = agents.some(({ id, name }) => previous.positions.get(id)?.name !== name)
      ? new Map(agents.map((agent) => [agent.id, { ...previous.positions.get(agent.id)!, ...agent }]))
      : previous.positions;
    return result(positions);
  }

  const old = previous?.positions;
  const neighbors = new Map<number, Position>();
  for (const [from, to] of pairs.values()) {
    const a = old?.get(from);
    const b = old?.get(to);
    if (a && !b && !neighbors.has(to)) neighbors.set(to, a);
    if (b && !a && !neighbors.has(from)) neighbors.set(from, b);
  }
  const nodes = agents.map((agent, index) => {
    const prior = old?.get(agent.id);
    if (prior) return { ...agent, x: prior.x, y: prior.y };
    const neighbor = neighbors.get(agent.id);
    const angle = (neighbor ? agent.id : index) * goldenAngle;
    const radius = neighbor ? 30 : Math.min(21, 420 / Math.sqrt(agents.length)) * Math.sqrt(index);
    return {
      ...agent,
      x: (neighbor?.x ?? width / 2) + Math.cos(angle) * radius,
      y: (neighbor?.y ?? plotHeight / 2) + Math.sin(angle) * radius / (neighbor ? 1 : 2.2),
    };
  });
  const positions = new Map(nodes.map((node) => [node.id, node]));
  const links = [...pairs.values()].map(([a, b]) => [positions.get(a)!, positions.get(b)!] as const);
  const cell = agents.length > 150 ? 30 : 52;
  const columns = Math.ceil(width / cell) + 2;
  const rows = Math.ceil(plotHeight / cell) + 2;
  for (let step = 0; step < steps; step++) {
    const cooling = 1 - step / (steps + 5);
    const grid: (number[] | undefined)[] = Array(columns * rows);
    const cells = nodes.map(({ x, y }, i) => {
      const col = 1 + Math.max(0, Math.min(columns - 3, Math.floor(x / cell)));
      const row = 1 + Math.max(0, Math.min(rows - 3, Math.floor(y / cell)));
      const key = row * columns + col;
      (grid[key] ??= []).push(i);
      return key;
    });
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let row = -1; row <= 1; row++) {
        for (let col = -1; col <= 1; col++) {
          const bucket = grid[cells[i] + row * columns + col];
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            const b = nodes[j];
            const dx = b.x - a.x || (a.y === b.y ? 1 : 0);
            const dy = b.y - a.y;
            const d2 = Math.max(16, dx * dx + dy * dy);
            if (d2 > cell * cell) continue;
            const force = cooling * Math.min(0.4, 430 / (d2 * Math.sqrt(d2)));
            a.x -= dx * force;
            a.y -= dy * force;
            b.x += dx * force;
            b.y += dy * force;
          }
        }
      }
    }
    for (const [a, b] of links) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const force = cooling * 0.045 * (distance - 1.3 * cell) / distance;
      a.x += dx * force;
      a.y += dy * force;
      b.x -= dx * force;
      b.y -= dy * force;
    }
    for (const n of nodes) {
      const prior = old?.get(n.id);
      if (prior) {
        n.x = Math.max(prior.x - maxDrift, Math.min(prior.x + maxDrift, n.x + (prior.x - n.x) * 0.15));
        n.y = Math.max(prior.y - maxDrift, Math.min(prior.y + maxDrift, n.y + (prior.y - n.y) * 0.15));
      }
      n.x = Math.max(margin, Math.min(width - margin, n.x));
      n.y = Math.max(margin, Math.min(plotHeight - margin, n.y));
    }
  }
  if (nodes.length && !old?.size) {
    const xs = nodes.map(({ x }) => x);
    const ys = nodes.map(({ y }) => y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const spanX = Math.max(...xs) - minX;
    const spanY = Math.max(...ys) - minY;
    const scale = Math.min(2.6, (width - 80) / Math.max(1, spanX), (plotHeight - 80) / Math.max(1, spanY));
    const scaleX = Math.min(scale * (nodes.length > 75 ? 1.65 : 1), (width - 80) / Math.max(1, spanX));
    for (const n of nodes) {
      n.x = width / 2 + (n.x - minX - spanX / 2) * scaleX;
      n.y = plotHeight / 2 + (n.y - minY - spanY / 2) * scale;
    }
  }
  return result(positions);
}
