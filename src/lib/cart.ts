// Cart maths for the order screen. Display only: the real total is computed by place_order in
// Postgres from database prices.

export const MAX_QTY = 9999;

export type CatalogItem = {
  productId: string;
  name: string;
  category: string;
  unit: string;
  photoUrl: string | null;
  priceCentavos: number;
  regularPriceCentavos: number;
  isSpecialPrice: boolean;
};

/** productId -> quantity (only positive quantities are kept). */
export type Cart = Record<string, number>;

export function clampQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_QTY, Math.max(0, Math.floor(value)));
}

export function setQty(cart: Cart, productId: string, qty: number): Cart {
  const next = { ...cart };
  const q = clampQty(qty);
  if (q === 0) delete next[productId];
  else next[productId] = q;
  return next;
}

/** Drops products that are not in the catalog any more (hidden or deleted). */
export function keepAvailable(cart: Cart, catalog: CatalogItem[]): Cart {
  const ids = new Set(catalog.map((c) => c.productId));
  const next: Cart = {};
  for (const [id, qty] of Object.entries(cart)) {
    const q = clampQty(qty);
    if (ids.has(id) && q > 0) next[id] = q;
  }
  return next;
}

export function cartLines(cart: Cart, catalog: CatalogItem[]) {
  return catalog
    .filter((c) => (cart[c.productId] ?? 0) > 0)
    .map((c) => ({ ...c, qty: cart[c.productId], lineTotalCentavos: cart[c.productId] * c.priceCentavos }));
}

export function cartTotal(cart: Cart, catalog: CatalogItem[]): number {
  return cartLines(cart, catalog).reduce((sum, l) => sum + l.lineTotalCentavos, 0);
}

export function cartCount(cart: Cart): number {
  return Object.values(cart).reduce((sum, q) => sum + q, 0);
}

/** Where a cart is kept on the phone: one per store, separate for admin encoding. */
export function cartStorageKey(who: "partner" | "admin", partnerId: string): string {
  return `lofrost:cart:${who}:${partnerId}`;
}
