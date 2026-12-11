const tickMs = 15_000;

export type WorldEvent = { id: number; title: string; startTick: number; endTick: number; start: number; end: number };

export function worldEvent(row: { id: number; created_at: string; data: unknown }): WorldEvent | null {
  if (!row.data || typeof row.data !== "object") return null;
  const { title, started_tick: startTick, ends_tick: endTick } = row.data as Record<string, unknown>;
  const start = Date.parse(row.created_at);
  if (!Number.isFinite(start) || typeof title !== "string" || !title.trim()
    || typeof startTick !== "number" || !Number.isSafeInteger(startTick)
    || typeof endTick !== "number" || !Number.isSafeInteger(endTick) || endTick <= startTick) return null;

  return { id: row.id, title, startTick, endTick, start, end: start + (endTick - startTick) * tickMs };
}

export function visibleEventBands(events: WorldEvent[], start: number, end: number) {
  if (start >= end) return [];
  return events.flatMap((event) => {
    const from = Math.max(event.start, start);
    const to = Math.min(event.end, end);
    return from < to ? [{ ...event, from, to }] : [];
  });
}

type EventBand = ReturnType<typeof visibleEventBands>[number];
type ChartReading = { at: number; values: number[] };

export function selectEventLabels(
  bands: EventBand[], readings: ChartReading[], xAt: (time: number) => number, left: number, right: number,
) {
  const scores = new Map<number, number>();
  for (let i = 1; i < readings.length; i++) {
    const before = readings[i - 1], after = readings[i];
    const change = Math.max(...after.values.map((value, j) => Math.abs(value - before.values[j])));
    if (change < 0.1) continue;
    const matching = bands.filter((band) => before.at < band.to && after.at > band.from);
    if (matching.length !== 1) continue;
    const { id } = matching[0];
    scores.set(id, Math.max(change, scores.get(id) ?? 0));
  }

  const labels = new Map<number, number>();
  const occupied: { from: number; to: number }[] = [];
  const ranked = bands.filter(({ id }) => scores.has(id)).sort((a, b) => scores.get(b.id)! - scores.get(a.id)!);
  for (const band of ranked) {
    const halfWidth = (band.title.length * 6 + 8) / 2;
    const x = Math.min(right - halfWidth, Math.max(left + halfWidth, xAt((band.from + band.to) / 2)));
    const from = x - halfWidth, to = x + halfWidth;
    if (from < left || to > right || occupied.some((slot) => from < slot.to && to > slot.from)) continue;
    labels.set(band.id, x);
    occupied.push({ from, to });
    if (labels.size === 2) break;
  }
  return labels;
}
