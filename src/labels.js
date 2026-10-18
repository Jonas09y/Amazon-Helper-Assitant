import QRCode from 'qrcode';
import { esc, truncate, money } from './utils.js';

/** Renders QR labels into #print-area and opens the print dialog. */
export async function printLabels(products) {
  const area = document.getElementById('print-area');
  const items = await Promise.all(
    products.map(async (p) => ({
      p,
      qr: await QRCode.toDataURL(p.sku, { margin: 1, width: 320, errorCorrectionLevel: 'M' }),
    })),
  );
  area.innerHTML = items
    .map(
      ({ p, qr }) => `
      <div class="label">
        <img src="${qr}" alt="QR code for ${esc(p.sku)}">
        <div class="label-text">
          <strong>${esc(p.sku)}</strong>
          <span>${esc(truncate(p.title || 'Untitled product', 70))}</span>
          ${p.price ? `<em>${money(p.price)} · ${esc(p.condition || '')}</em>` : ''}
        </div>
      </div>`,
    )
    .join('');
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 150)));
  window.print();
}
