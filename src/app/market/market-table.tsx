"use client";

import Link from "next/link";
import { useState } from "react";
import type { MarketRow } from "./load-market";

const columns = [
  { key: "name", label: "Product" },
  { key: "price", label: "Price", hint: "current price" },
  { key: "history", label: "Price history", hint: "first recorded price" },
  { key: "stock", label: "Stock" },
  { key: "maker", label: "Maker" },
  { key: "buyers", label: "Buyers", hint: "number of distinct buyers" },
  { key: "failedBuys", label: "Failed buys", hint: "number of recorded failed attempts" },
] as const;
type SortKey = (typeof columns)[number]["key"];

function sortValue(row: MarketRow, key: SortKey) {
  if (key === "maker") return row.maker.name;
  if (key === "buyers") return row.buyers.length;
  if (key === "history") return row.history[0]?.price;
  return row[key];
}

function PriceHistory({ history }: { history: MarketRow["history"] }) {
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

function Participants({ people, units }: { people: MarketRow["buyers"]; units?: boolean }) {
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
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: "name", ascending: true });
  const sorted = [...products].sort((a, b) => {
    const left = sortValue(a, sort.key);
    const right = sortValue(b, sort.key);
    const byName = () => a.name.localeCompare(b.name) || a.id.localeCompare(b.id, undefined, { numeric: true });
    if (left == null || right == null) return (Number(left == null) - Number(right == null)) || byName();
    const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
    return (sort.ascending ? order : -order) || byName();
  });

  return (
    <div className="overflow-x-auto border border-stone-200 bg-white" role="region" aria-label="Sortable product listings" tabIndex={0}>
      <table className="w-full min-w-[770px] border-collapse text-left text-sm">
        <thead className="bg-stone-50 text-xs text-stone-600">
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" aria-sort={sort.key === column.key ? sort.ascending ? "ascending" : "descending" : undefined}
                className="whitespace-nowrap border-b border-r border-stone-200 last:border-r-0">
                <button type="button" title={`Sort by ${"hint" in column ? column.hint : column.label.toLowerCase()}`}
                  onClick={() => setSort({ key: column.key, ascending: sort.key !== column.key || !sort.ascending })}
                  className="w-full px-4 py-3 text-left hover:bg-stone-100 hover:text-stone-900">
                  {column.label} <span aria-hidden className={sort.key === column.key ? "text-fuchsia-800" : "text-stone-400"}>
                    {sort.key === column.key ? (sort.ascending ? "↑" : "↓") : "⇅"}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-200">
          {sorted.map((product) => (
            <tr key={product.id} className="align-top hover:bg-stone-50/70 [&>*]:border-r [&>*]:border-stone-200 [&>*]:px-4 [&>*]:py-3 [&>*:last-child]:border-r-0">
              <th scope="row" className="min-w-36">
                <Link href={`/product/${product.id}`} prefetch={false} className="font-semibold text-stone-900 hover:text-fuchsia-800 hover:underline">{product.name}</Link>
                <span className="mt-1 block text-xs font-normal text-stone-500">
                  {product.kind}{product.kind === "tool" && ` · Quality ${product.quality}/3`}
                </span>
              </th>
              <td className="font-mono tabular-nums">{product.price}¢</td>
              <td><PriceHistory history={product.history} /></td>
              <td className="whitespace-nowrap">
                {product.stock > 0 ? <span className="font-mono tabular-nums">{product.stock}</span> : (
                  <span className="rounded bg-amber-50 px-1.5 py-1 text-xs font-medium text-amber-900">Sold out</span>
                )}
              </td>
              <td><Link href={`/agent/${product.maker.id}`} prefetch={false} className={profileClass}>{product.maker.name}</Link></td>
              <td>
                <span className="font-mono tabular-nums">{product.buyers.length}</span>
                {product.buyers.length > 0 && <Participants people={product.buyers} units />}
              </td>
              <td>
                <span className={`font-mono tabular-nums ${product.failedBuys ? "text-rose-800" : ""}`}>{product.failedBuys}</span>
                {product.failures.length > 0 && <Participants people={product.failures} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
