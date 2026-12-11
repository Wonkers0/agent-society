export type EnergyReading = [at: number, energy: number];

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
  events: ReplayEvent[];
};

export const FRAME_MS = 5_000;
const STARTING_ENERGY = 70;

export function compactReadings(readings: EnergyReading[], start: number) {
  const compact: EnergyReading[] = [];
  let previous = STARTING_ENERGY;
  for (const [at, energy] of readings.sort((a, b) => a[0] - b[0])) {
    if (energy === previous) continue;
    compact.push([at - start, energy]);
    previous = energy;
  }
  return compact;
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

const eventTime = (event: ReplayEvent) => event.at;
const readingTime = (reading: EnergyReading) => reading[0];

export function getFrame(replay: Replay, frame: number) {
  const at = Math.min(replay.end, replay.start + frame * FRAME_MS);
  const latest = at === replay.end;
  const from = frame === 0 ? 0 : upperBound(replay.events, replay.start + (frame - 1) * FRAME_MS, eventTime);
  let aliveCount = 0;
  const agents = replay.agents.map((agent) => {
    const alive = latest ? agent.alive : agent.diedAt === null || agent.diedAt > at;
    if (alive) aliveCount++;
    const energy = !alive ? 0 : latest ? agent.energy :
      agent.readings[upperBound(agent.readings, at - replay.start, readingTime) - 1]?.[1] ?? STARTING_ENERGY;
    return { id: agent.id, name: agent.name, alive, energy };
  });
  return {
    at,
    agents,
    alive: aliveCount,
    events: replay.events.slice(from, upperBound(replay.events, at, eventTime)),
  };
}
