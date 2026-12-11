const MOODS: [RegExp, string, string][] = [
  [/desperat|starv|panic|terrif|dying|frantic/i, "#e11d48", "desperate"],
  [/ang|furious|frustrat|bitter|resent|irritat|betray|jealous|envious/i, "#f97316", "angry"],
  [/sad|lonel|ignor|reject|hurt|grief|depress|melanchol|down|hopeless|abandon/i, "#3b82f6", "sad"],
  [/anx|worr|nerv|uneas|scared|afraid|tense|stress|insecure/i, "#eab308", "anxious"],
  [/happ|joy|content|grateful|excit|proud|elat|hope|cheer|delight|satisf|optimis|warm|loved|tender|fond|affection|gentle|kind|generous|relie/i, "#22c55e", "happy / hopeful"],
  [/scheming|mischiev|cunning|calculat|ambitio|determin|plotting/i, "#a855f7", "scheming"],
  [/curio|intrig|playful|amus|calm|neutral|pensive|thought|reflect|wonder|wry|dry|sardonic|pragmatic|wary|steady/i, "#94a3b8", "curious"],
];

// Mood words are the agent's own; we don't map them to colors. Color encodes energy only.
export function moodColor(mood: string | null | undefined): string {
  void mood;
  return "#57534e";
}

export function energyColor(energy: number | null | undefined): string {
  const e = energy ?? 100;
  return e < 25 ? "#e11d48" : e < 50 ? "#f59e0b" : "#22c55e";
}

export const ENERGY_LEGEND = [
  { color: "#22c55e", label: "energy 50+" },
  { color: "#f59e0b", label: "25–49" },
  { color: "#e11d48", label: "under 25" },
];

export const MOOD_LEGEND = MOODS.map(([, c, l]) => ({ color: c, label: l }));
void MOOD_LEGEND;

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
