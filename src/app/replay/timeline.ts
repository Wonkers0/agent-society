export type ReplayAgent = {
  id: number;
  name: string;
  alive: boolean;
  energy: number;
  diedAt: number | null;
  readings: { at: number; energy: number }[];
};

export type ReplayEvent = {
  id: number;
  at: number;
  kind: string;
  text: string;
};

export type Replay = {
  start: number;
  end: number;
  agents: ReplayAgent[];
  events: ReplayEvent[];
};

export const FRAME_MS = 5_000;

export function upperBound(rows: readonly { at: number }[], time: number) {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (rows[mid].at <= time) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function getFrame(replay: Replay, frame: number) {
  const at = Math.min(replay.end, replay.start + frame * FRAME_MS);
  const latest = at === replay.end;
  const from = frame === 0 ? 0 : upperBound(replay.events, replay.start + (frame - 1) * FRAME_MS);
  const agents = replay.agents.map((agent) => {
    const alive = latest ? agent.alive : agent.diedAt === null || agent.diedAt > at;
    const reading = agent.readings[upperBound(agent.readings, at) - 1];
    const energy = !alive ? 0 : latest ? agent.energy : reading?.energy ?? 70;
    return { id: agent.id, name: agent.name, alive, energy };
  });
  return {
    at,
    agents,
    alive: agents.filter((agent) => agent.alive).length,
    events: replay.events.slice(from, upperBound(replay.events, at)),
  };
}
