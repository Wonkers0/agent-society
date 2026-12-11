import type { PointerEvent } from "react";

// Acts on mouse press instead of click: a click needs press and release on the same node, which a live feed can swap in between.
export function onPress(action: () => void) {
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button === 0) action();
    },
    onClick: action,
  };
}

export function setUrlParam(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value == null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(window.history.state, "", url);
}
