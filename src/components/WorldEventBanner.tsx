import type { World } from "./types";

export const WORLD_EVENT_ICON = "🌍";

export default function WorldEventBanner({ world }: { world: World | null }) {
  if (!world?.active_event) return null;

  const ticksLeft = world.active_event_ends_tick != null ? Math.max(0, world.active_event_ends_tick - world.tick) : null;
  return (
    <aside aria-label="World event" className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-amber-950 sm:px-6">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-sm font-semibold"><span aria-hidden="true">{WORLD_EVENT_ICON}</span> {world.active_event_title}</h2>
        {ticksLeft != null && <span className="text-xs">{ticksLeft} {ticksLeft === 1 ? "tick" : "ticks"} left</span>}
      </div>
      <p className="mt-1 text-sm">{world.active_event_summary}</p>
    </aside>
  );
}
