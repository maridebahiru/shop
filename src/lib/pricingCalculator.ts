/**
 * Pricing calculation helper.
 * Calculates profit per unit and interest percentage from purchase price and selling price.
 * 
 * Rules:
 * - Profit per unit = selling price − purchase price
 * - Interest % = (profit / purchase price) × 100
 * - Round to 2 decimals.
 * - Purchase price = 0 -> show "—" (no divide-by-zero).
 * - Interest %: Green if positive, red if zero or negative.
 * - Warn if selling price < purchase price: "Selling below cost".
 */

export interface PricingCalculation {
  profitPerUnit: number | null;
  interestPercent: number | null;
  profitFormatted: string;
  interestFormatted: string;
  isPositive: boolean;
  isZeroOrNegative: boolean;
  isBelowCost: boolean;
}

export function calculatePricing(
  purchasePrice: number,
  sellingPrice: number
): PricingCalculation {
  // If purchase price is 0 or negative, avoid divide-by-zero
  if (!purchasePrice || purchasePrice <= 0) {
    const profit = (sellingPrice !== undefined && sellingPrice !== null && !isNaN(sellingPrice)) 
      ? sellingPrice - (purchasePrice || 0) 
      : null;

    return {
      profitPerUnit: profit,
      interestPercent: null,
      profitFormatted: profit !== null ? profit.toFixed(2) : '—',
      interestFormatted: '—',
      isPositive: false,
      isZeroOrNegative: false,
      isBelowCost: false,
    };
  }

  // Calculate profit and interest percentage
  const profit = sellingPrice - purchasePrice;
  const interest = (profit / purchasePrice) * 100;
  const roundedInterest = Math.round(interest * 100) / 100;
  const roundedProfit = Math.round(profit * 100) / 100;

  return {
    profitPerUnit: roundedProfit,
    interestPercent: roundedInterest,
    profitFormatted: roundedProfit.toFixed(2),
    interestFormatted: `${roundedInterest >= 0 ? '+' : ''}${roundedInterest.toFixed(2)}%`,
    isPositive: roundedInterest > 0,
    isZeroOrNegative: roundedInterest <= 0,
    isBelowCost: sellingPrice < purchasePrice,
  };
}

