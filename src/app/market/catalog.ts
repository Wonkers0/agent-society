import type { MarketHistory, MarketRow } from "./load-market";

export type SortKey = "name" | "price" | "history" | "stock" | "maker" | "buyers" | "failedBuys";
export const pageSize = 40;
export const defaultSort: { key: SortKey; ascending: boolean } = { key: "buyers", ascending: false };
export const emptyHistory: MarketHistory = { history: [], buyers: [], failures: [], failedBuys: 0 };

function sortValue(row: MarketRow, key: SortKey, history?: MarketHistory) {
  if (key === "maker") return row.maker.name;
  if (key === "buyers") return row.buyerCount;
  if (key === "history") return history?.history[0]?.price;
  if (key === "failedBuys") return history?.failedBuys;
  return row[key];
}

export function sortCatalog(products: MarketRow[], { key, ascending }: { key: SortKey; ascending: boolean },
  history: Record<string, MarketHistory> | null,
) {
  return [...products].sort((a, b) => {
    const left = sortValue(a, key, history ? history[a.id] ?? emptyHistory : undefined);
    const right = sortValue(b, key, history ? history[b.id] ?? emptyHistory : undefined);
    const byName = () => a.name.localeCompare(b.name) || a.id.localeCompare(b.id, undefined, { numeric: true });
    if (left == null || right == null) return (Number(left == null) - Number(right == null)) || byName();
    const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
    return (ascending ? order : -order) || byName();
  });
}
