import Link from "next/link";
import AgentSearch from "./AgentSearch";
import ClickDebug from "./ClickDebug";

type Tab = "town" | "chirper" | "news" | "trends" | "network" | "stats" | "replay" | "graveyard" | "market" | "clans";

export default function Shell({ tab, children }: { tab?: Tab; children: React.ReactNode }) {
  const t = (key: Tab, href: string, label: string) => (
    <Link
      href={href}
      className={`flex shrink-0 items-center whitespace-nowrap border-r border-stone-200 px-3 text-xs font-medium transition-colors last:border-r-0 lg:border-l lg:border-r-0 lg:px-4 lg:text-sm ${
        tab === key ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
      }`}
    >
      {label}
    </Link>
  );
  const primary = (
    <>
      <Link href="/tour" className="flex shrink-0 items-center whitespace-nowrap border-r border-stone-200 px-3 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 lg:border-l lg:border-r-0 lg:px-4 lg:text-sm">
        Tour
      </Link>
      {t("town", "/", "The Town")}
      {t("chirper", "/chirper", "Chirper")}
      {t("market", "/market", "Market")}
      {t("news", "/news", "News")}
    </>
  );
  const more = (
    <>
      {t("trends", "/trends", "Trends")}
      {t("network", "/network", "Network")}
      {t("clans", "/clans", "Clans")}
      {t("stats", "/stats", "Stats")}
      {t("replay", "/replay", "Replay")}
      {t("graveyard", "/graveyard", "Graveyard")}
    </>
  );
  const moreActive = tab === "trends" || tab === "network" || tab === "clans" || tab === "stats" || tab === "replay" || tab === "graveyard";
  const tabs = (
    <>
      {primary}
      {more}
    </>
  );
  return (
    <div className="mx-auto min-h-screen max-w-[1320px] overflow-x-clip border-stone-200 bg-white/70 sm:border-x">
      <nav className="sticky top-0 z-40 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="flex h-11 items-stretch lg:h-14">
          <Link href="/" className="flex min-w-0 items-center gap-2 px-3.5 text-sm font-semibold tracking-tight text-stone-900 sm:px-5 sm:text-base">
            <Logo /> <span className="truncate">Agent Society</span>
          </Link>
          <span className="flex items-center gap-1.5 px-1 font-mono text-[11px] uppercase tracking-widest text-stone-500 sm:gap-2 sm:px-3">
            <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" /> live
          </span>
          <div className="ml-auto flex shrink-0 items-stretch">
            <AgentSearch />
            <div className="hidden items-stretch xl:flex">{tabs}</div>
            <div className="hidden items-stretch lg:flex xl:hidden">
              {primary}
              <details className="group relative flex items-stretch">
                <summary
                  className={`flex cursor-pointer list-none items-center gap-1 border-l border-stone-200 px-4 text-sm font-medium transition-colors [&::-webkit-details-marker]:hidden ${
                    moreActive ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                  }`}
                >
                  More <span aria-hidden className="text-xs transition-transform group-open:rotate-180">▾</span>
                </summary>
                <div className="absolute right-0 top-full flex min-w-40 flex-col border border-stone-200 bg-white shadow-lg [&>a]:h-10 [&>a]:border-b [&>a]:border-l-0 [&>a]:border-r-0 [&>a:last-child]:border-b-0">
                  {more}
                </div>
              </details>
            </div>
          </div>
        </div>
        <div className="flex h-9 overflow-x-auto border-t border-stone-200 lg:hidden">{tabs}</div>
      </nav>
      {children}
      <ClickDebug />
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
