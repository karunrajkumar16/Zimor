export interface StockIndicatorResult {
  stock: number;
  showWarning: boolean;
  text: string | null;
  tone: 'none' | 'standard' | 'danger';
  isOutOfStock: boolean;
}

/**
 * Computes the PDP low-stock indicator state directly from backend inventory count:
 * - stock >= 20: no low-stock warning
 * - 10 <= stock <= 19: "Only a few pieces left in stock" in standard text color
 * - 1 <= stock <= 9: "Only <N> piece(s) left in stock" in red
 * - stock <= 0: "Out of Stock" in red and checkout/cart actions disabled
 */
export function getProductStockIndicator(rawStock: unknown): StockIndicatorResult {
  const numeric = typeof rawStock === 'number' ? rawStock : Number(rawStock ?? 0);
  const stock = Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : 0;

  if (stock >= 20) {
    return {
      stock,
      showWarning: false,
      text: null,
      tone: 'none',
      isOutOfStock: false,
    };
  }

  if (stock >= 10) {
    return {
      stock,
      showWarning: true,
      text: 'Only a few pieces left in stock',
      tone: 'standard',
      isOutOfStock: false,
    };
  }

  if (stock >= 1) {
    return {
      stock,
      showWarning: true,
      text: `Only ${stock} ${stock === 1 ? 'piece' : 'pieces'} left in stock`,
      tone: 'danger',
      isOutOfStock: false,
    };
  }

  return {
    stock: 0,
    showWarning: true,
    text: 'Out of Stock',
    tone: 'danger',
    isOutOfStock: true,
  };
}
