export type SeoRouteMode = 'home' | 'store' | 'payment';

function upsertMetaTag(
  selector: string,
  attrs: Record<string, string>,
  content: string
): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkTag(rel: string, href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function syncDocumentSeo(mode: SeoRouteMode): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const origin = window.location.origin;
  const pathname =
    mode === 'store' ? '/store' : mode === 'payment' ? window.location.pathname : '/';
  const canonicalUrl = `${origin}${pathname}`;
  const imageUrl = `${origin}/innowear-emblem.jpg`;

  const title =
    mode === 'store'
      ? 'InnoWear Fashion Collection — Shop Online 24/7'
      : mode === 'payment'
        ? 'InnoWear Secure Order Checkout'
        : 'InnoWear IEMS — Fashion Store & Control Centre';

  const description =
    mode === 'store'
      ? 'Shop InnoWear Fashion Collection clothes, shoes, and bags online 24/7 in ZMW with Airtel Money, MTN MoMo, card, and WhatsApp checkout.'
      : mode === 'payment'
        ? 'Complete your InnoWear Fashion Collection online order securely with Airtel Money, MTN MoMo, or card.'
        : 'Shop InnoWear Fashion Collection online 24/7 or manage ZMW POS sales, inventory, and mobile money payments across desktop and mobile.';

  const robots =
    mode === 'payment'
      ? 'noindex, nofollow'
      : 'index, follow, max-image-preview:large, max-snippet:-1';

  document.title = title;
  upsertLinkTag('canonical', canonicalUrl);
  upsertMetaTag('meta[name="description"]', { name: 'description' }, description);
  upsertMetaTag('meta[name="robots"]', { name: 'robots' }, robots);

  upsertMetaTag('meta[property="og:title"]', { property: 'og:title' }, title);
  upsertMetaTag('meta[property="og:description"]', { property: 'og:description' }, description);
  upsertMetaTag('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl);
  upsertMetaTag('meta[property="og:image"]', { property: 'og:image' }, imageUrl);

  upsertMetaTag('meta[name="twitter:title"]', { name: 'twitter:title' }, title);
  upsertMetaTag('meta[name="twitter:description"]', { name: 'twitter:description' }, description);
  upsertMetaTag('meta[name="twitter:image"]', { name: 'twitter:image' }, imageUrl);

  const jsonLdEl = document.getElementById('innowear-jsonld');
  if (jsonLdEl) {
    jsonLdEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'ClothingStore',
          name: 'InnoWear Fashion Collection',
          url: `${origin}/store`,
          image: imageUrl,
          logo: imageUrl,
          description:
            'Shop InnoWear Fashion Collection clothes, shoes, and bags online 24/7 in Lusaka, Zambia.',
          address: {
            '@type': 'PostalAddress',
            addressLocality: 'Lusaka',
            addressCountry: 'ZM',
          },
          currenciesAccepted: 'ZMW',
          paymentAccepted: 'Cash, Airtel Money, MTN MoMo, Card',
        },
        {
          '@type': 'WebApplication',
          name: 'InnoWear IEMS',
          url: origin,
          image: imageUrl,
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'All',
          description,
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'ZMW',
          },
        },
      ],
    });
  }
}
