export type EnergyReading = [at: number, energy: number];
export type TraceReading = [agentId: number, at: number, energy: number];

export type ReplayAgent = {
  id: number;
  name: string;
  alive: boolean;
  energy: number;
  diedAt: number | null;
  readings: EnergyReading[];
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
};

export const FRAME_MS = 5_000;
export const CHUNK_MS = 60_000;
const STARTING_ENERGY = 70;

export function energyChunks(start: number, end: number) {
  const chunks: [from: number, to: number][] = [];
  for (let from = start; from < end; from += CHUNK_MS) chunks.push([from, Math.min(end, from + CHUNK_MS)]);
  return chunks;
}

// Append one chunk of trace readings (chunks must arrive in time order), keeping only energy changes per agent.
export function appendReadings(replay: Replay, readings: TraceReading[], byId: Map<number, ReplayAgent>) {
  for (const [agentId, at, energy] of [...readings].sort((a, b) => a[1] - b[1])) {
    const agent = byId.get(agentId);
    if (!agent) continue;
    const previous = agent.readings.at(-1)?.[1] ?? STARTING_ENERGY;
    if (energy !== previous) agent.readings.push([at - replay.start, energy]);
  }
}

export function frameWindow(replay: Replay, frame: number): [from: number, to: number] {
  const to = Math.min(replay.end, replay.start + frame * FRAME_MS);
  return [Math.min(to, replay.start + (frame - 1) * FRAME_MS), to];
}

function upperBound<T>(rows: readonly T[], time: number, timestamp: (row: T) => number) {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (timestamp(rows[mid]) <= time) low = mid + 1;
    else high = mid;
  }
  return low;
}

const readingTime = (reading: EnergyReading) => reading[0];

// Energy is null for frames past `loadedUntil`, the end of the energy history loaded so far.
export function getFrame(replay: Replay, frame: number, loadedUntil = replay.end) {
  const at = Math.min(replay.end, replay.start + frame * FRAME_MS);
  const latest = at === replay.end;
  const known = latest || at <= loadedUntil;
  let aliveCount = 0;
  const agents = replay.agents.map((agent) => {
    const alive = latest ? agent.alive : agent.diedAt === null || agent.diedAt > at;
    if (alive) aliveCount++;
    const energy: number | null = !alive ? 0 : latest ? agent.energy : !known ? null :
      agent.readings[upperBound(agent.readings, at - replay.start, readingTime) - 1]?.[1] ?? STARTING_ENERGY;
    return { id: agent.id, name: agent.name, alive, energy };
  });
  return { at, agents, alive: aliveCount, known };
}
