"use client";

import { useEffect, useState } from "react";

export function useRenderClock(renderedAt: number) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  return hydrated ? Date.now() : renderedAt;
}
