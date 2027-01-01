import { fxQuote } from './ange-flip-math.js';

// The extraction checklist lasts one hour. The profit is in Chaos, so look at
// I WANT the selected currency, I HAVE Chaos. Never use the opposite bid.
export const FX_TTL = 3600;
export function extractionGoal(settings, flip, chaosDiv, now = Date.now() / 1000) {
  const unit = ['chaos', 'div', 'ex'].includes(settings.profitUnit) ? settings.profitUnit : 'div';
  const minimum = Number.isFinite(settings.minimumProfit) && settings.minimumProfit > 0 ? settings.minimumProfit : 0;
  const fixed = settings.fixedProfit === true;
  const needsAmount = fixed && minimum === 0;
  const point = unit === 'chaos' ? { price: 1 } : fxQuote(flip, unit, 'chaos', { now, ttl: FX_TTL });
  const perChaos = point?.price ?? null;
  // Both extraction calculators store prices in div. This is only their internal
  // scale. The requested minimum is always converted through the direct market.
  const minimumDiv = needsAmount ? null : minimum === 0 ? 0 : perChaos && Number.isFinite(chaosDiv) && chaosDiv > 0
    ? minimum / perChaos * chaosDiv : null;
  // Preserve the saved percentage. Only this calculation bypasses it in fixed mode.
  return { unit, minimum, perChaos, minimumDiv, at: point?.at, fixed, needsAmount,
    margin: fixed ? 0 : settings.margin };
}
