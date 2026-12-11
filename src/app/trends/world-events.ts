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
