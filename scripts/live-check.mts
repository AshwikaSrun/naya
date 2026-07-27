import { fetchStore } from '../lib/sources/shopify/fetchStore';
const r = await fetchStore('cobblestore.com', { limit: 5, maxPages: 1, timeoutMs: 12000 });
console.log(r.status, r.error ?? '', r.listings.length, 'listings');
for (const l of r.listings.slice(0, 3)) console.log(' ', l.title.slice(0, 50), '|', JSON.stringify(l.measurements));
