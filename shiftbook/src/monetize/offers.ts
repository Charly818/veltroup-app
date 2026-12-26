/** Reads the price and a free trial out of a Google Play subscription. No imports, so it can be tested in Node. */
export type Price = { price: string; trialDays?: number };
type Phase = { billingPeriod: string; billingCycleCount: number; formattedPrice: string; priceAmountMicros: string };
type Offer = { displayPrice?: string; offerTokenAndroid?: string | null; pricingPhasesAndroid?: { pricingPhaseList: Phase[] } | null };

/** "P7D", "P1W", "P1W3D" → days (a month counts as 30). */
export function periodDays(iso: string): number {
  const m = iso.match(/^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/);
  if (!m) return 0;
  const [y, mo, w, d] = m.slice(1).map(x => Number(x ?? 0));
  return y * 365 + mo * 30 + w * 7 + d;
}

/**
 * Google returns the base plan and every offer this account can still use. The one with a free trial wins;
 * the price shown is always the regular one, which is the last phase.
 */
export function subPrice(p: { displayPrice?: string; subscriptionOffers?: Offer[] | null }): Price & { token?: string } {
  const offers = p.subscriptionOffers ?? [];
  const free = (o: Offer) => (o.pricingPhasesAndroid?.pricingPhaseList ?? []).find(f => Number(f.priceAmountMicros) === 0);
  const best = offers.find(free) ?? offers.find(o => o.pricingPhasesAndroid?.pricingPhaseList.length === 1) ?? offers[0];
  const phases = best?.pricingPhasesAndroid?.pricingPhaseList ?? [];
  const f = best && free(best);
  const trialDays = f ? periodDays(f.billingPeriod) * Math.max(1, f.billingCycleCount) : 0;
  return {
    price: phases[phases.length - 1]?.formattedPrice || best?.displayPrice || p.displayPrice || '',
    ...(trialDays ? { trialDays } : {}),
    ...(best?.offerTokenAndroid ? { token: best.offerTokenAndroid } : {}),
  };
}
