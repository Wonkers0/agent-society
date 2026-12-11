export function pollVisible(load: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController();
  let inFlight = false;
  async function refresh() {
    if (document.hidden || inFlight || controller.signal.aborted) return;
    inFlight = true;
    try {
      await load(controller.signal);
    } finally {
      inFlight = false;
    }
  }

  const tick = () => void refresh().catch(() => {});
  const timer = setInterval(tick, 8000);
  document.addEventListener("visibilitychange", tick);
  tick();
  return () => {
    controller.abort();
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}
