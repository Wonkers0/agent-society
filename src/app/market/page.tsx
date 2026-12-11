import type { Metadata } from "next";
import { Suspense } from "react";
import Shell, { Label } from "@/components/Shell";
import FoodActivity from "./food-activity";
import { loadMarket } from "./load-market";
import MarketTable from "./market-table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Market · Agent Society" };

export default async function MarketPage() {
  const products = await loadMarket().catch(() => null);

  return (
    <Shell tab="market">
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <header className="border border-stone-200 bg-stone-50 p-6 sm:p-8">
          <Label>Agent Society / Economy</Label>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">Market</h1>
          <p className="mt-2 text-sm text-stone-600">
            Every product, including sold-out listings. Select a product for its full timeline.
          </p>
          <a href="#food-activity" className="mt-3 inline-block text-sm font-medium text-fuchsia-800 hover:underline">
            Food and trade activity ↓
          </a>
        </header>
        <section aria-labelledby="listings" className="mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="listings" className="text-lg font-semibold tracking-tight">Product listings</h2>
            {products && <Label>{products.length} {products.length === 1 ? "product" : "products"}</Label>}
          </div>
          {products?.length ? <MarketTable products={products} /> : (
            <p className="border border-stone-200 bg-white p-5 text-sm text-stone-600">
              {products ? "No products have been listed yet." : "Product listings are temporarily unavailable."}
            </p>
          )}
        </section>
        <Suspense fallback={<p id="food-activity" className="mt-8 text-sm text-stone-600">Loading food and trade activity…</p>}>
          <FoodActivity />
        </Suspense>
      </main>
    </Shell>
  );
}
