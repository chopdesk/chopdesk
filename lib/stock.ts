// One rule for stock status, used by Home, Stock and Orders so they
// can never disagree. It goes by quantity, not percentage.

export const LOW_STOCK_AT = 5

export type StockLevel = 'out' | 'low' | 'ok'

export const stockLevel = (quantity: number): StockLevel =>
  quantity <= 0 ? 'out' : quantity <= LOW_STOCK_AT ? 'low' : 'ok'
