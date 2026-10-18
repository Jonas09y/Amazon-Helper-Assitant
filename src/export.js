import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { db } from './db.js';
import { settings } from './settings.js';
import { download } from './utils.js';

const MAX_IMAGES = 9; // MAIN + PT01..PT08

const imageName = (sku, i) => (i === 0 ? `${sku}.MAIN.jpg` : `${sku}.PT${String(i).padStart(2, '0')}.jpg`);

const searchLink = (p) =>
  `https://www.${settings.marketplace}/s?k=${encodeURIComponent(p.searchQuery || p.title || p.notes || '')}`;

const HOW_TO = [
  ['SnapList export — how to upload to Amazon'],
  [''],
  ['1. Products that ALREADY exist on Amazon (Listing Type = "Match existing ASIN")'],
  ['   Seller Central > Catalog > Add Products > search the ASIN > "Sell this product".'],
  ['   Enter the SKU, price, condition and quantity from this sheet.'],
  [''],
  ['2. NEW products (Listing Type = "New listing")'],
  ['   If the item has no barcode, request a GTIN exemption first (Seller Central > search "GTIN exemption").'],
  ['   Then Add Products > "I\'m adding a product not sold on Amazon" and copy the title, bullets, description and search terms.'],
  [''],
  ['3. Photos'],
  ['   Seller Central > Catalog > Upload Images > upload the files from the "images" folder (or zip them).'],
  ['   Files are named SKU.MAIN.jpg, SKU.PT01.jpg ... so Amazon attaches them to the right product automatically.'],
];

export async function exportZip(products, onProgress) {
  if (!products.length) throw new Error('No products to export.');
  const zip = new JSZip();
  const imgFolder = zip.folder('images');
  const rows = [];

  for (const [n, p] of products.entries()) {
    onProgress?.(`Packing ${p.sku}`, (n / products.length) * 90);
    const names = [];
    for (const [i, id] of p.images.slice(0, MAX_IMAGES).entries()) {
      const blob = await db.getImage(id);
      if (!blob) continue;
      const name = imageName(p.sku, i);
      imgFolder.file(name, blob);
      names.push(name);
    }
    const b = p.bullets || [];
    rows.push({
      SKU: p.sku,
      Status: p.status === 'ready' ? 'Ready' : 'Draft',
      'Listing Type': p.listingType === 'new' ? 'New listing (GTIN exemption)' : 'Match existing ASIN',
      ASIN: p.asin || '',
      'Product Name': p.title || '',
      Brand: p.brand || '',
      Category: p.category || '',
      Condition: p.condition || '',
      Price: p.price ? Number(p.price) : '',
      Quantity: p.quantity === '' ? '' : Number(p.quantity),
      'Bullet Point 1': b[0] || '',
      'Bullet Point 2': b[1] || '',
      'Bullet Point 3': b[2] || '',
      'Bullet Point 4': b[3] || '',
      'Bullet Point 5': b[4] || '',
      'Product Description': p.description || '',
      'Search Terms': p.keywords || '',
      'Main Image': names[0] || '',
      'Other Images': names.slice(1).join(', '),
      'Seller Notes': p.notes || '',
      'Amazon Search Link': searchLink(p),
    });
  }

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = Object.keys(rows[0]).map((k) => ({ wch: /Bullet|Description|Name|Terms|Link/.test(k) ? 50 : 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Listings');
  const help = XLSX.utils.aoa_to_sheet(HOW_TO);
  help['!cols'] = [{ wch: 120 }];
  XLSX.utils.book_append_sheet(wb, help, 'How to upload');
  zip.file('listings.xlsx', XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
  zip.file('README.txt', HOW_TO.map((r) => r[0]).join('\r\n'));

  onProgress?.('Compressing…', 95);
  const blob = await zip.generateAsync({ type: 'blob' });
  const stamp = new Date().toISOString().slice(0, 10);
  download(blob, `snaplist-amazon-${stamp}.zip`);
}

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Full backup (products + photos) to move data between devices. */
export async function exportBackup() {
  const products = await db.allProducts();
  const images = [];
  for (const p of products) {
    for (const id of p.images) {
      const blob = await db.getImage(id);
      if (blob) images.push({ id, data: await blobToDataUrl(blob) });
    }
  }
  const json = JSON.stringify({ app: 'snaplist', version: 1, exportedAt: new Date().toISOString(), products, images });
  download(new Blob([json], { type: 'application/json' }), `snaplist-backup-${new Date().toISOString().slice(0, 10)}.json`);
  return products.length;
}

export async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'snaplist' || !Array.isArray(data.products)) throw new Error('This is not a SnapList backup file.');
  for (const img of data.images || []) {
    const blob = await (await fetch(img.data)).blob();
    await db.putImage(img.id, blob);
  }
  for (const p of data.products) await db.putProduct(p);
  return data.products.length;
}
