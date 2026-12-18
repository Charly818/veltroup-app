import {
  initConnection, fetchProducts, requestPurchase, finishTransaction,
  purchaseUpdatedListener, purchaseErrorListener,
} from 'expo-iap';

// Same consumable ids on the App Store and Google Play.
export const SKUS = ['tip_199', 'tip_499', 'tip_999'];

// onResult('thanks' | 'fail' | 'cancel'); returns a cleanup function
export function startTips(onResult) {
  const ok = purchaseUpdatedListener(async (purchase) => {
    if (purchase.purchaseState === 'pending') return;
    try {
      await finishTransaction({ purchase, isConsumable: true });
      onResult('thanks');
    } catch { onResult('fail'); }
  });
  const bad = purchaseErrorListener((e) => onResult(e.code === 'user-cancelled' ? 'cancel' : 'fail'));
  return () => { ok.remove(); bad.remove(); };
}

export async function loadPrices() {
  await initConnection();
  const list = (await fetchProducts({ skus: SKUS, type: 'in-app' })) || [];
  return SKUS.map((id) => list.find((p) => p.id === id)?.displayPrice || null);
}

export async function buyTip(sku) {
  await loadPrices();
  await requestPurchase({ request: { apple: { sku }, google: { skus: [sku] } }, type: 'in-app' });
}
