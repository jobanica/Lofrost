"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { placeOrderAction } from "@/lib/orders/actions";
import { cartCount, cartLines, cartTotal, keepAvailable, MAX_QTY, setQty, type Cart, type CatalogItem } from "@/lib/cart";
import { formatPeso } from "@/lib/money";
import { keysOf, PRODUCT_CATEGORY } from "@/lib/labels";
import { newId } from "@/lib/ids";
import { Alert } from "@/components/ui";

type Saved = { cart: Cart; notes: string; key: string };

/**
 * Shopee-style order screen: product cards with − / + buttons, running total at the bottom,
 * then a "check your order" step. The cart is kept on the phone (localStorage) so leaving the page
 * does not lose it. Prices shown are for display; Postgres computes the real total.
 */
export function OrderBuilder({
  catalog,
  storageKey,
  partnerId = null,
  storeName,
  initialCart = null,
  notice,
}: {
  catalog: CatalogItem[];
  /** Where the cart is kept on this phone (one per store). */
  storageKey: string;
  /** Admin encoding for a partner; null when the partner orders for themself. */
  partnerId?: string | null;
  storeName?: string;
  /** "Order again": start from these items instead of the saved cart. */
  initialCart?: Cart | null;
  notice?: string;
}) {
  const [cart, setCart] = useState<Cart>(() => (initialCart ? keepAvailable(initialCart, catalog) : {}));
  const [notes, setNotes] = useState("");
  // One idempotency key per version of the cart: a retry of the same cart reuses it, any change
  // makes a new one.
  const [key, setKey] = useState<string>(() => newId());
  const [loaded, setLoaded] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);

  // Restore the saved cart once, on the phone (not during server render).
  useEffect(() => {
    if (!initialCart) {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Saved | null;
        if (saved && typeof saved === "object") {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from localStorage
          setCart(keepAvailable(saved.cart ?? {}, catalog));
          setNotes(typeof saved.notes === "string" ? saved.notes : "");
          if (typeof saved.key === "string") setKey(saved.key);
        }
      } catch {
        // A broken saved cart is simply ignored.
      }
    }
    setLoaded(true);
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loaded) return;
    if (Object.keys(cart).length === 0 && notes === "") localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify({ cart, notes, key } satisfies Saved));
  }, [cart, notes, key, loaded, storageKey]);

  function changeQty(productId: string, qty: number) {
    setCart((c) => setQty(c, productId, qty));
    setKey(newId());
    setError(null);
  }

  const lines = cartLines(cart, catalog);
  const total = cartTotal(cart, catalog);
  const count = cartCount(cart);

  function placeOrder() {
    if (submitting.current || lines.length === 0) return;
    submitting.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await placeOrderAction({
          items: lines.map((l) => ({ product_id: l.productId, qty: l.qty })),
          notes,
          idempotency_key: key,
          partner_id: partnerId,
        });
        // Success redirects to the order page; we only get here on an error.
        if (result?.error) setError(result.error);
      } catch {
        setError("Could not reach LOFROST. Check your internet and tap Confirm order again.");
      } finally {
        submitting.current = false;
      }
    });
  }

  if (catalog.length === 0) {
    return <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-base">No products to order right now.</p>;
  }

  if (reviewing) {
    return (
      <div className="pb-6">
        <h2 className="mb-1 text-xl font-bold">Check your order</h2>
        {storeName ? <p className="mb-4 text-base text-slate-600">For {storeName}</p> : <div className="mb-4" />}
        <ul className="divide-y divide-slate-200 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {lines.map((l) => (
            <li key={l.productId} className="flex items-start justify-between gap-3 p-4">
              <div>
                <p className="text-base font-semibold">{l.name}</p>
                <p className="text-base text-slate-600">
                  {l.qty} {l.unit} × {formatPeso(l.priceCentavos)}
                </p>
              </div>
              <p className="text-base font-semibold">{formatPeso(l.lineTotalCentavos)}</p>
            </li>
          ))}
          <li className="flex items-center justify-between p-4">
            <p className="text-lg font-bold">Total</p>
            <p className="text-xl font-bold" data-testid="review-total">{formatPeso(total)}</p>
          </li>
        </ul>

        <label className="mt-5 block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Note for LOFROST (optional)</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, 500))}
            rows={3}
            placeholder="e.g. Please deliver after lunch"
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-lg outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          />
        </label>

        <p className="mt-3 text-sm text-slate-500">Payment is made when your order is delivered.</p>
        <div className="mt-4 space-y-3">
          <Alert kind="error">{error}</Alert>
          <button
            type="button"
            onClick={placeOrder}
            disabled={pending}
            aria-busy={pending}
            className="min-h-14 w-full rounded-xl bg-brand-600 px-4 text-lg font-bold text-white active:bg-brand-700 disabled:bg-brand-500/60"
          >
            {pending ? "Placing order…" : `Confirm order · ${formatPeso(total)}`}
          </button>
          <button
            type="button"
            onClick={() => setReviewing(false)}
            disabled={pending}
            className="min-h-12 w-full rounded-xl bg-white px-4 text-base font-semibold text-brand-700 ring-1 ring-brand-600 active:bg-brand-50 disabled:opacity-60"
          >
            Back — change items
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-28">
      {notice ? <p className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-base text-brand-900 ring-1 ring-brand-100">{notice}</p> : null}

      {keysOf(PRODUCT_CATEGORY).map((category) => {
        const items = catalog.filter((c) => c.category === category);
        if (items.length === 0) return null;
        return (
          <section key={category} className="mb-6">
            <h2 className="mb-3 text-lg font-semibold">{PRODUCT_CATEGORY[category]}</h2>
            <ul className="space-y-3">
              {items.map((item) => (
                <ProductCard
                  key={item.productId}
                  item={item}
                  qty={cart[item.productId] ?? 0}
                  onChange={(q) => changeQty(item.productId, q)}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <div className="fixed inset-x-0 bottom-[var(--tabbar-h)] z-20 border-t border-slate-200 bg-white shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:right-4 lg:bottom-4 lg:left-[17rem] lg:rounded-br-[28px]">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-slate-600">
              {count === 0 ? "No items yet" : `${count} ${count === 1 ? "item" : "items"}`}
            </p>
            <p className="text-xl font-bold" data-testid="cart-total">{formatPeso(total)}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReviewing(true);
              window.scrollTo({ top: 0 });
            }}
            disabled={count === 0}
            className="min-h-14 shrink-0 rounded-xl bg-brand-600 px-6 text-lg font-bold text-white active:bg-brand-700 disabled:bg-slate-300"
          >
            Place order
          </button>
        </div>
      </div>
    </div>
  );
}

function ProductCard({ item, qty, onChange }: { item: CatalogItem; qty: number; onChange: (qty: number) => void }) {
  return (
    <li className={`rounded-2xl bg-white p-3 shadow-sm ring-1 ${qty > 0 ? "ring-2 ring-brand-600" : "ring-slate-200"}`}>
      <div className="flex gap-3">
        {item.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Supabase public URL, already compressed
          <img src={item.photoUrl} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-2xl font-bold text-brand-600">
            {item.name.slice(0, 1)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold leading-snug">{item.name}</p>
          <p className="mt-1 text-lg">
            <span className="font-bold">{formatPeso(item.priceCentavos)}</span>
            <span className="text-base text-slate-500"> / {item.unit}</span>
          </p>
          {item.isSpecialPrice ? (
            <p className="text-sm text-green-700">
              Your special price <span className="text-slate-400 line-through">{formatPeso(item.regularPriceCentavos)}</span>
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onChange(qty - 1)}
          disabled={qty === 0}
          aria-label={`Less ${item.name}`}
          className="flex h-12 w-14 items-center justify-center rounded-xl bg-slate-100 text-2xl font-bold text-slate-800 active:bg-slate-200 disabled:opacity-40"
        >
          −
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_QTY}
          value={qty}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChange(Number(e.target.value || 0))}
          aria-label={`How many ${item.name}`}
          className="h-12 w-16 rounded-xl border border-slate-300 text-center text-xl font-semibold outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        />
        <button
          type="button"
          onClick={() => onChange(qty + 1)}
          disabled={qty >= MAX_QTY}
          aria-label={`More ${item.name}`}
          className="flex h-12 w-14 items-center justify-center rounded-xl bg-brand-600 text-2xl font-bold text-white active:bg-brand-700 disabled:opacity-40"
        >
          +
        </button>
      </div>
    </li>
  );
}
