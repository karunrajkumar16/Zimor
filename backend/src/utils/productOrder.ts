import crypto from 'crypto';

/**
 * Sorts products in storefront / admin curated order:
 * products with finite numeric `sortOrder` appear first (ascending),
 * followed by legacy products without `sortOrder` (newest createdAt first).
 */
export function sortProductsByDisplayOrder<
  T extends { sortOrder?: number | null; createdAt?: unknown }
>(products: T[]): T[] {
  return [...products].sort((a, b) => {
    const hasA = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
    const hasB = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
    if (hasA && hasB) {
      if (a.sortOrder !== b.sortOrder) {
        return (a.sortOrder as number) - (b.sortOrder as number);
      }
    } else if (hasA) {
      return -1;
    } else if (hasB) {
      return 1;
    }

    const dateA = a.createdAt ? new Date(a.createdAt as string | number | Date).getTime() : 0;
    const dateB = b.createdAt ? new Date(b.createdAt as string | number | Date).getTime() : 0;
    return dateB - dateA;
  });
}

/**
 * Deterministic fingerprint of the catalog's ordering state for optimistic concurrency checks.
 */
export function computeCatalogOrderVersion(
  products: Array<{ id?: string; _id?: unknown; sortOrder?: number | null; createdAt?: unknown }>
): string {
  const normalized = products.map((p) => ({
    id: String(p.id || p._id || ''),
    sortOrder: typeof p.sortOrder === 'number' && Number.isFinite(p.sortOrder) ? p.sortOrder : null,
    createdAt: p.createdAt,
  }));
  const sorted = sortProductsByDisplayOrder(normalized);
  const signature = sorted.map((p) => `${p.id}:${p.sortOrder === null ? 'null' : p.sortOrder}`).join('|');
  return crypto.createHash('sha256').update(signature).digest('hex').slice(0, 16);
}

/**
 * Merges a reordered subset of product IDs back into the exact positions
 * originally occupied by those IDs in the full sorted catalog, preserving
 * relative and absolute positions of all unrelated / filtered / unpublished products.
 */
export function computeMergedSortOrders(
  fullSortedIds: string[],
  reorderedSubsetIds: string[]
): Map<string, number> {
  if (!Array.isArray(reorderedSubsetIds) || reorderedSubsetIds.length === 0) {
    const err: any = new Error('orderedIds must be a non-empty array of product IDs');
    err.status = 400;
    throw err;
  }

  const seen = new Set<string>();
  const cleanSubset: string[] = [];
  for (const rawId of reorderedSubsetIds) {
    const id = String(rawId || '').trim();
    if (!id) {
      const err: any = new Error('Product IDs in orderedIds must be non-empty strings');
      err.status = 400;
      throw err;
    }
    if (seen.has(id)) {
      const err: any = new Error(`Duplicate product ID detected in order payload: ${id}`);
      err.status = 400;
      throw err;
    }
    seen.add(id);
    cleanSubset.push(id);
  }

  const fullSet = new Set(fullSortedIds);
  const missing = cleanSubset.filter((id) => !fullSet.has(id));
  if (missing.length > 0) {
    const err: any = new Error(`Unknown or deleted product ID(s) in order payload: ${missing.join(', ')}`);
    err.status = 400;
    throw err;
  }

  const occupiedIndices: number[] = [];
  for (let i = 0; i < fullSortedIds.length; i++) {
    if (seen.has(fullSortedIds[i])) {
      occupiedIndices.push(i);
    }
  }

  const nextFullOrder = [...fullSortedIds];
  for (let i = 0; i < occupiedIndices.length; i++) {
    nextFullOrder[occupiedIndices[i]] = cleanSubset[i];
  }

  const result = new Map<string, number>();
  for (let i = 0; i < nextFullOrder.length; i++) {
    result.set(nextFullOrder[i], i);
  }
  return result;
}
