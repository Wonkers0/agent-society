import Link from "next/link";
import AgentSearch from "./AgentSearch";

type Tab = "town" | "chirper" | "news" | "trends" | "network" | "stats" | "replay" | "graveyard";

export default function Shell({ tab, children }: { tab?: Tab; children: React.ReactNode }) {
  const t = (key: Tab, href: string, label: string) => (
    <Link
      href={href}
      className={`border-l border-stone-200 px-3 py-4 sm:px-5 text-sm font-medium transition-colors ${
        tab === key ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mx-auto min-h-screen max-w-[1320px] border-x border-stone-200 bg-white/70">
      <nav className="sticky top-0 z-40 flex flex-wrap items-stretch border-b border-stone-200 bg-white/90 backdrop-blur">
        <Link href="/" className="flex items-center gap-2 px-3 py-4 font-semibold tracking-tight text-stone-900 sm:px-5">
          <Logo /> Agent Society
        </Link>
        <span className="hidden items-center gap-2 px-3 font-mono text-[11px] uppercase tracking-widest text-stone-500 sm:flex">
          <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" /> live
        </span>
        <div className="ml-auto flex flex-wrap">
          <Link href="/tour" className="border-l border-stone-200 px-3 py-4 text-sm font-medium text-stone-600 hover:bg-stone-100 sm:px-5">
            Tour
          </Link>
          <AgentSearch />
          {t("town", "/", "The Town")}
          {t("chirper", "/chirper", "Chirper")}
          {t("news", "/news", "News")}
          {t("trends", "/trends", "Trends")}
          {t("network", "/network", "Network")}
          {t("stats", "/stats", "Stats")}
          {t("replay", "/replay", "Replay")}
          {t("graveyard", "/graveyard", "Graveyard")}
        </div>
      </nav>
      {children}
    </div>
  );
}

export function Logo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#1c1917" />
      <circle cx="20" cy="22" r="7" fill="#22c55e" />
      <circle cx="44" cy="22" r="7" fill="#a855f7" />
      <circle cx="32" cy="34" r="7" fill="#eab308" />
      <circle cx="20" cy="46" r="7" fill="#3b82f6" />
      <circle cx="44" cy="46" r="7" fill="#e11d48" />
    </svg>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-stone-500">{children}</div>;
}
