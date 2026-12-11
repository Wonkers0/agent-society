"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { defaultSort, emptyHistory, pageSize, sortCatalog } from "./catalog";
import type { MarketHistory, MarketRow } from "./load-market";

const columns = [
  { key: "name", label: "Product" },
  { key: "price", label: "Price", hint: "current price" },
  { key: "history", label: "Price history", hint: "first recorded price" },
  { key: "stock", label: "Stock" },
  { key: "maker", label: "Maker" },
  { key: "buyers", label: "Buyers", hint: "number of distinct buyers" },
  { key: "failedBuys", label: "Failed buys", hint: "number of recorded failed attempts" },
] as const;

function PriceHistory({ history }: { history: MarketHistory["history"] }) {
  if (!history.length) return <span className="text-stone-500">Not recorded</span>;
  const first = history[0];
  const last = history[history.length - 1];
  const timeSpan = Date.parse(last.at) - Date.parse(first.at);
  let low = first.price;
  let high = first.price;
  for (const { price } of history) {
    low = Math.min(low, price);
    high = Math.max(high, price);
  }
  const points = history.map(({ price, at }, i) => ({
    x: 4 + 112 * (timeSpan ? (Date.parse(at) - Date.parse(first.at)) / timeSpan : i / Math.max(1, history.length - 1)),
    y: high === low ? 16 : 28 - 24 * (price - low) / (high - low),
  }));
  const path = points.map(({ x, y }, i) => i === 0 ? `M${x},${y}` : `H${x}V${y}`).join(" ");
  const label = history.length === 1
    ? `${first.price}¢ · 1 listing`
    : `${first.price}¢ → ${last.price}¢ · ${history.length} listings`;

  return (
    <div className="w-32">
      <svg viewBox="0 0 120 32" className="h-8 w-full overflow-visible text-fuchsia-800" role="img" aria-label={`Recorded asking prices: ${label}`}>
        <path d="M4,28 H116" stroke="var(--color-stone-200)" fill="none" />
        <path d={path} stroke="currentColor" strokeWidth={1.5} fill="none" />
        {points.map(({ x, y }, i) => (
          <circle key={i} cx={x} cy={y} r={2.5} fill="currentColor">
            <title>{`${new Date(history[i].at).toISOString().replace("T", " ").slice(0, 19)} UTC · ${history[i].price}¢ per unit`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-1 text-xs text-stone-500">{label}</div>
    </div>
  );
}

const profileClass = "font-medium text-fuchsia-800 hover:underline";

function Participants({ people, units }: { people: MarketHistory["buyers"]; units?: boolean }) {
  return (
    <ul className="mt-1 flex min-w-24 flex-wrap gap-x-2 gap-y-0.5 text-xs">
      {people.map(({ id, name, count }) => (
        <li key={id} className="whitespace-nowrap">
          <Link href={`/agent/${id}`} prefetch={false} className={profileClass}>{name}</Link>{" "}
          <span className="text-stone-500">×{count}<span className="sr-only">{units ? " units" : " attempts"}</span></span>
        </li>
      ))}
    </ul>
  );
}

export default function MarketTable({ products }: { products: MarketRow[] }) {
  const [sort, setSort] = useState(defaultSort);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [history, setHistory] = useState<Record<string, MarketHistory> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/market/history", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Market history unavailable");
        return response.json();
      })
      .then((data: Record<string, MarketHistory>) => setHistory(data))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const sorted = useMemo(() => sortCatalog(products, sort, history), [products, sort, history]);
  const unavailable = <span className="text-stone-500">—</span>;

  return (
    <>
    {!history && <p role="status" className="mb-2 text-xs text-stone-600">
      {failed ? "Market history is temporarily unavailable." : "Current prices, stock, and buyer counts shown. Historical details are loading."}
    </p>}
    <div className="overflow-x-auto border border-stone-200 bg-white" role="region" aria-label="Sortable product listings" tabIndex={0}>
      <table className="w-full min-w-[770px] border-collapse text-left text-sm">
        <thead className="bg-stone-50 text-xs text-stone-600">
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" aria-sort={sort.key === column.key ? sort.ascending ? "ascending" : "descending" : undefined}
                className="whitespace-nowrap border-b border-r border-stone-200 last:border-r-0">
                <button type="button" title={`Sort by ${"hint" in column ? column.hint : column.label.toLowerCase()}`}
                  disabled={!history && (column.key === "history" || column.key === "failedBuys")}
                  onClick={() => {
                    setSort({ key: column.key, ascending: sort.key !== column.key || !sort.ascending });
                    setVisibleCount(pageSize);
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-stone-100 hover:text-stone-900 disabled:opacity-60">
                  {column.label} <span aria-hidden className={sort.key === column.key ? "text-fuchsia-800" : "text-stone-400"}>
                    {sort.key === column.key ? (sort.ascending ? "↑" : "↓") : "⇅"}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-200">
          {sorted.slice(0, visibleCount).map((product) => {
            const details = history ? history[product.id] ?? emptyHistory : null;
            return (
            <tr key={product.id} className="align-top hover:bg-stone-50/70 [&>*]:border-r [&>*]:border-stone-200 [&>*]:px-4 [&>*]:py-3 [&>*:last-child]:border-r-0">
              <th scope="row" className="min-w-36">
                <Link href={`/product/${product.id}`} prefetch={false} className="font-semibold text-stone-900 hover:text-fuchsia-800 hover:underline">{product.name}</Link>
                <span className="mt-1 block text-xs font-normal text-stone-500">
                  {product.kind}{product.kind === "tool" && ` · Quality ${product.quality}/3`}
                </span>
              </th>
              <td className="font-mono tabular-nums">{product.price}¢</td>
              <td>{details ? <PriceHistory history={details.history} /> : unavailable}</td>
              <td className="whitespace-nowrap">
                {product.stock > 0 ? <span className="font-mono tabular-nums">{product.stock}</span> : (
                  <span className="rounded bg-amber-50 px-1.5 py-1 text-xs font-medium text-amber-900">Sold out</span>
                )}
              </td>
              <td><Link href={`/agent/${product.maker.id}`} prefetch={false} className={profileClass}>{product.maker.name}</Link></td>
              <td>
                <span className="font-mono tabular-nums">{product.buyerCount}</span>
                {!!details?.buyers.length && <Participants people={details.buyers} units />}
              </td>
              <td>
                {details ? <span className={`font-mono tabular-nums ${details.failedBuys ? "text-rose-800" : ""}`}>{details.failedBuys}</span> : unavailable}
                {!!details?.failures.length && <Participants people={details.failures} />}
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    {products.length > pageSize && (
      <div className="mt-3 flex items-center justify-between gap-2 text-sm">
        <span aria-live="polite">Showing {Math.min(visibleCount, products.length)} of {products.length} products</span>
        {visibleCount < products.length && (
          <button type="button" onClick={() => setVisibleCount((count) => count + pageSize)}
            className="border border-stone-200 px-3 py-1 hover:bg-stone-100">Show more</button>
        )}
      </div>
    )}
    </>
  );
}
