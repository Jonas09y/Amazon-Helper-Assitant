import { openMatchModal } from './matchModal.js';
import './style.css';
import { db, newId, makeSku } from './db.js';
import { processPhoto } from './image.js';
import { generateListing, testConnection } from './ai.js';
import { exportZip, exportBackup, importBackup } from './export.js';
import { printLabels } from './labels.js';
import { startScanner, stopScanner } from './scan.js';
import { settings, saveSettings, MARKETPLACES } from './settings.js';
import { esc, icon, money, debounce, toast, progress } from './utils.js';

const app = document.getElementById('app');
const MAX_PHOTOS = 9;

/* ---------- theme toggle ---------- */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'light' ? '#f4f5fa' : '#0b0d17';
}
function toggleTheme() {
  const next = settings.theme === 'dark' ? 'light' : 'dark';
  saveSettings({ theme: next });
  applyTheme(next);
  updateThemeBtn();
}
function updateThemeBtn() {
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.innerHTML = icon(settings.theme === 'dark' ? 'sun' : 'moon');
}
applyTheme(settings.theme);

const CONDITIONS = ['New', 'Used - Like New', 'Used - Very Good', 'Used - Good', 'Used - Acceptable', 'Collectible'];

/* ---------- object URL bookkeeping (revoked on every route change) ---------- */
let urls = [];
const objUrl = (blob) => {
  const u = URL.createObjectURL(blob);
  urls.push(u);
  return u;
};

/* ---------- helpers ---------- */
const amazonSearchUrl = (p) =>
  `https://www.${settings.marketplace}/s?k=${encodeURIComponent(p.searchQuery || p.title || p.notes || '')}`;

const productUrl = (sku) => `#/p/${encodeURIComponent(sku)}`;

function blankProduct(fields) {
  const now = Date.now();
  return {
    sku: makeSku(settings.skuPrefix),
    title: '',
    brand: '',
    category: '',
    condition: 'New',
    price: '',
    quantity: 1,
    bullets: ['', '', '', '', ''],
    description: '',
    keywords: '',
    notes: '',
    asin: '',
    listingType: 'match',
    searchQuery: '',
    priceHint: '',
    images: [],
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
}

const toggle = (id, label, hint, checked, disabled = false) => `
  <label class="toggle ${disabled ? 'is-disabled' : ''}" for="${id}">
    <input type="checkbox" id="${id}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
    <span class="switch" aria-hidden="true"></span>
    <span class="toggle-text"><strong>${label}</strong><small>${hint}</small></span>
  </label>`;

const stat = (label, value, ic) => `
  <div class="stat card">
    <span class="stat-icon">${icon(ic)}</span>
    <div><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>
  </div>`;

async function processFiles(files, removeBg, startPct = 0, spanPct = 100) {
  const ids = [];
  const blobs = [];
  for (const [i, file] of files.entries()) {
    const base = startPct + (i / files.length) * spanPct;
    progress.update(`Photo ${i + 1} of ${files.length}`, base);
    const blob = await processPhoto(file, {
      removeBg,
      onProgress: (label, f) =>
        progress.update(`Photo ${i + 1} of ${files.length} — ${label}`, base + (f * spanPct) / files.length),
    });
    const id = newId();
    await db.putImage(id, blob);
    ids.push(id);
    blobs.push(blob);
  }
  return { ids, blobs };
}

/* =========================================================================
   HOME — product list
   ========================================================================= */
async function renderHome() {
  const products = (await db.allProducts()).sort((a, b) => b.createdAt - a.createdAt);
  const ready = products.filter((p) => p.status === 'ready').length;
  const value = products.reduce((s, p) => s + (parseFloat(p.price) || 0) * (parseInt(p.quantity, 10) || 0), 0);
  const photos = products.reduce((s, p) => s + p.images.length, 0);

  app.innerHTML = `
    <section class="hero fade-in">
      <div>
        <p class="eyebrow">Inventory</p>
        <h1>Your products</h1>
        <p class="muted">Snap, clean up and prepare Amazon listings. Everything stays on this device.</p>
      </div>
      <a href="#/new" class="btn btn-primary btn-lg" id="btn-new-hero">${icon('camera')} New product</a>
    </section>

    <section class="stats fade-in">
      ${stat('Products', products.length, 'box')}
      ${stat('Ready to list', ready, 'check')}
      ${stat('Inventory value', money(value), 'zap')}
      ${stat('Photos', photos, 'image')}
    </section>

    ${
      products.length
        ? `<section class="toolbar fade-in">
            <div class="search-wrap">${icon('search')}<input id="search" class="input" type="search" placeholder="Search by title, SKU or brand…" aria-label="Search products"></div>
            <div class="chips" id="filters" role="tablist">
              <button class="chip active" data-f="all" id="filter-all">All</button>
              <button class="chip" data-f="draft" id="filter-draft">Draft</button>
              <button class="chip" data-f="ready" id="filter-ready">Ready</button>
            </div>
            <div class="toolbar-actions">
              <button class="btn btn-ghost" id="btn-labels">${icon('printer')} Labels</button>
              <button class="btn btn-secondary" id="btn-export">${icon('download')} Export for Amazon</button>
            </div>
          </section>
          <section id="grid" class="grid"></section>`
        : `<section class="empty card fade-in">
            <div class="empty-art">${icon('camera')}</div>
            <h2>No products yet</h2>
            <p class="muted">Take a photo of the first item. SnapList removes the background, writes the listing and creates a SKU label.</p>
            <a href="#/new" class="btn btn-primary btn-lg" id="btn-new-empty">${icon('plus')} Add your first product</a>
          </section>`
    }`;

  if (!products.length) return;

  let filter = 'all';
  let query = '';
  const grid = document.getElementById('grid');
  const visible = () =>
    products.filter(
      (p) =>
        (filter === 'all' || p.status === filter) &&
        (!query || `${p.title} ${p.sku} ${p.brand} ${p.notes}`.toLowerCase().includes(query)),
    );

  const draw = () => {
    const list = visible();
    grid.innerHTML = list.length
      ? list
          .map(
            (p, i) => `
        <a class="card product-card fade-in" style="animation-delay:${Math.min(i, 12) * 30}ms" href="${productUrl(p.sku)}" id="card-${esc(p.sku)}">
          <div class="thumb">
            ${p.images.length ? `<img data-img="${p.images[0]}" alt="${esc(p.title || 'Product photo')}">` : `<div class="thumb-empty">${icon('image')}</div>`}
            <span class="badge badge-${p.status}">${p.status === 'ready' ? 'Ready' : 'Draft'}</span>
            ${p.images.length > 1 ? `<span class="photo-count">${icon('image')}${p.images.length}</span>` : ''}
          </div>
          <div class="card-body">
            <h3>${esc(p.title || p.notes || 'Untitled product')}</h3>
            <div class="card-meta"><code>${esc(p.sku)}</code><span class="price">${p.price ? money(p.price) : '—'}</span></div>
          </div>
        </a>`,
          )
          .join('')
      : `<p class="muted center pad">No products match.</p>`;
    grid.querySelectorAll('img[data-img]').forEach(async (img) => {
      const blob = await db.getImage(img.dataset.img);
      if (blob) img.src = objUrl(blob);
    });
  };
  draw();

  document.getElementById('search').addEventListener('input', (e) => {
    query = e.target.value.trim().toLowerCase();
    draw();
  });
  document.getElementById('filters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    filter = b.dataset.f;
    document.querySelectorAll('#filters .chip').forEach((c) => c.classList.toggle('active', c === b));
    draw();
  });
  document.getElementById('btn-labels').addEventListener('click', () => {
    const list = visible();
    if (!list.length) return toast('No products to print', 'warn');
    printLabels(list);
  });
  document.getElementById('btn-export').addEventListener('click', async () => {
    const list = visible();
    if (!list.length) return toast('No products to export', 'warn');
    progress.show('Preparing Amazon export');
    try {
      await exportZip(list, (d, p) => progress.update(d, p));
      toast(`Exported ${list.length} product${list.length > 1 ? 's' : ''}`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      progress.hide();
    }
  });
}

/* =========================================================================
   NEW PRODUCT
   ========================================================================= */
function renderNew() {
  const files = [];
  const hasKey = Boolean(settings.geminiKey);

  app.innerHTML = `
    <section class="page-head fade-in">
      <p class="eyebrow">Step by step</p>
      <h1>New product</h1>
      <p class="muted">Take a few photos — the first one becomes the main Amazon image.</p>
    </section>

    <form id="new-form" class="stack narrow" novalidate>
      <div class="card pad fade-in">
        <h2 class="card-title"><span class="step">1</span> Photos</h2>
        <div class="capture-row">
          <label class="capture-btn primary" for="in-camera">${icon('camera')}<span>Take photo</span>
            <input id="in-camera" type="file" accept="image/*" capture="environment" hidden></label>
          <label class="capture-btn" for="in-gallery">${icon('image')}<span>From gallery</span>
            <input id="in-gallery" type="file" accept="image/*" multiple hidden></label>
        </div>
        <div id="previews" class="previews"></div>
        <p class="hint">Tip: plain surface, good light, product centered. Up to ${MAX_PHOTOS} photos.</p>
      </div>

      <div class="card pad fade-in">
        <h2 class="card-title"><span class="step">2</span> Details</h2>
        <label class="field"><span>What is it? <em>(optional — helps the AI)</em></span>
          <input id="f-notes" class="input" placeholder="e.g. Stainless steel water bottle, 32 oz, blue"></label>
        <div class="row3">
          <label class="field"><span>Condition</span>
            <select id="f-condition" class="input">${CONDITIONS.map((c) => `<option>${c}</option>`).join('')}</select></label>
          <label class="field"><span>Price (USD)</span>
            <input id="f-price" class="input" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></label>
          <label class="field"><span>Quantity</span>
            <input id="f-qty" class="input" type="number" min="0" step="1" value="1" inputmode="numeric"></label>
        </div>
      </div>

      <div class="card pad fade-in">
        <h2 class="card-title"><span class="step">3</span> Automation</h2>
        ${toggle('opt-bg', 'Remove background', 'Pure white background, as Amazon requires for the main image. Runs on this device.', settings.removeBg)}
        ${toggle(
          'opt-ai',
          'Write the listing with AI',
          hasKey ? 'Title, bullet points, description and keywords from your photos.' : 'Add a free Gemini API key in <a href="#/settings">Settings</a> to enable.',
          hasKey && settings.useAi,
          !hasKey,
        )}
      </div>

      <button class="btn btn-primary btn-lg btn-block" id="btn-create" type="submit">${icon('sparkle')} Create listing</button>
    </form>`;

  const previews = document.getElementById('previews');
  const draw = () => {
    previews.innerHTML = files
      .map(
        (f, i) => `
      <div class="preview ${i === 0 ? 'is-main' : ''}">
        <img src="${f.url}" alt="Photo ${i + 1}">
        ${i === 0 ? '<span class="main-tag">MAIN</span>' : `<button type="button" class="mini" data-main="${i}" title="Make main photo" aria-label="Make main photo">${icon('star')}</button>`}
        <button type="button" class="mini danger" data-del="${i}" title="Remove photo" aria-label="Remove photo">${icon('x')}</button>
      </div>`,
      )
      .join('');
  };
  const add = (list) => {
    for (const file of list) {
      if (files.length >= MAX_PHOTOS) {
        toast(`Maximum ${MAX_PHOTOS} photos per product`, 'warn');
        break;
      }
      files.push({ file, url: objUrl(file) });
    }
    draw();
  };
  ['in-camera', 'in-gallery'].forEach((id) =>
    document.getElementById(id).addEventListener('change', (e) => {
      add([...e.target.files]);
      e.target.value = '';
    }),
  );
  previews.addEventListener('click', (e) => {
    const m = e.target.closest('[data-main]');
    const d = e.target.closest('[data-del]');
    if (m) files.unshift(...files.splice(Number(m.dataset.main), 1));
    if (d) files.splice(Number(d.dataset.del), 1);
    if (m || d) draw();
  });

  document.getElementById('new-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!files.length) return toast('Add at least one photo', 'warn');
    const removeBg = document.getElementById('opt-bg').checked;
    const useAi = document.getElementById('opt-ai').checked;
    saveSettings(hasKey ? { removeBg, useAi } : { removeBg });

    const notes = document.getElementById('f-notes').value.trim();
    const condition = document.getElementById('f-condition').value;
    const price = document.getElementById('f-price').value;
    const quantity = document.getElementById('f-qty').value;

    progress.show('Creating your listing');
    try {
      const { ids, blobs } = await processFiles(files.map((f) => f.file), removeBg, 0, useAi ? 80 : 100);
      const p = blankProduct({ notes, condition, price, quantity, images: ids });
      if (useAi) {
        progress.update('Writing the listing with AI…', 88);
        try {
          Object.assign(p, await generateListing({ images: blobs, notes, condition }));
        } catch (err) {
          toast(`AI step skipped: ${err.message}`, 'error');
        }
      }
      await db.putProduct(p);
      progress.hide();
      toast('Product created', 'success');
      location.hash = productUrl(p.sku);
    } catch (err) {
      console.error(err);
      progress.hide();
      toast(`Something went wrong: ${err.message}`, 'error');
    }
  });
}

/* =========================================================================
   PRODUCT DETAIL / EDITOR
   ========================================================================= */
const FIELDS = ['title', 'brand', 'category', 'condition', 'price', 'quantity', 'description', 'keywords', 'notes', 'asin', 'listingType'];

async function renderProduct(sku) {
  const p = await db.getProduct(sku);
  if (!p) {
    app.innerHTML = `<section class="empty card fade-in"><h1>Product not found</h1><p class="muted">No product with SKU <code>${esc(sku)}</code>.</p><a class="btn btn-primary" href="#/">Back to products</a></section>`;
    return;
  }
  p.bullets = [...(p.bullets || []), '', '', '', '', ''].slice(0, 5);

  const counter = (id, max, bytes = false) =>
    `<span class="counter" data-for="${id}" data-max="${max}" ${bytes ? 'data-bytes="1"' : ''}></span>`;

  app.innerHTML = `
    <section class="page-head product-head fade-in">
      <a href="#/" class="back" id="link-back">${icon('back')} Products</a>
      <div class="row-between wrap">
        <div class="min0">
          <h1 id="p-heading">${esc(p.title || 'Untitled product')}</h1>
          <div class="head-meta"><code class="sku">${esc(p.sku)}</code><span id="save-state" class="save-state">${icon('check')} Saved</span></div>
        </div>
        <div class="segmented" id="status" role="group" aria-label="Listing status">
          <button type="button" data-s="draft" id="status-draft">Draft</button>
          <button type="button" data-s="ready" id="status-ready">${icon('check')} Ready</button>
        </div>
      </div>
    </section>

    <div class="product-layout">
      <div class="stack">
        <div class="card pad fade-in">
          <div class="gallery-main" id="gallery-main"><img id="main-img" alt="Main product image"><span class="main-tag">MAIN</span></div>
          <div id="thumbs" class="thumbs"></div>
          <div class="gallery-actions">
            <label class="btn btn-ghost" for="add-photos">${icon('plus')} Add photos<input id="add-photos" type="file" accept="image/*" multiple hidden></label>
            <label class="check"><input type="checkbox" id="add-bg" ${settings.removeBg ? 'checked' : ''}> Remove background</label>
          </div>
        </div>

        <div class="card pad fade-in">
          <h2 class="card-title">${icon('search')} Is it already on Amazon?</h2>
          <p class="muted small">If the same product is already sold, list it against its ASIN — no barcode needed.</p>
          <button id="btn-match-online" class="btn btn-ai btn-block" type="button" style="margin-bottom:8px">
            ${icon('sparkle')} ¿Es este tu producto? Confirmar fotos oficiales
          </button>
          <a id="amazon-link" class="btn btn-secondary btn-block" target="_blank" rel="noopener" href="${amazonSearchUrl(p)}">${icon('external')} Search on ${esc(settings.marketplace)}</a>
          <form id="match-form" class="stack-sm" onsubmit="return false">
            <label class="field"><span>Listing type</span>
              <select id="f-listingType" class="input">
                <option value="match">Match existing ASIN</option>
                <option value="new">New listing (GTIN exemption)</option>
              </select></label>
            <label class="field" id="asin-field"><span>ASIN</span><input id="f-asin" class="input mono" maxlength="10" placeholder="B0XXXXXXXX" autocomplete="off"></label>
            <p id="listing-hint" class="hint"></p>
          </form>
        </div>

        <div class="card pad actions-card fade-in">
          <button class="btn btn-ghost" id="btn-label">${icon('printer')} Print label</button>
          <button class="btn btn-ghost" id="btn-export-one">${icon('download')} Export</button>
          <button class="btn btn-danger" id="btn-delete">${icon('trash')} Delete</button>
        </div>
      </div>

      <form id="details-form" class="card pad stack-sm fade-in" onsubmit="return false">
        <div class="row-between">
          <h2 class="card-title">Listing details</h2>
          <button type="button" class="btn btn-ai" id="btn-ai">${icon('sparkle')} Write with AI</button>
        </div>
        <p class="ai-hint" id="price-hint" ${p.priceHint ? '' : 'hidden'}>${icon('zap')} AI price hint: <b>${esc(p.priceHint)}</b></p>

        <label class="field"><span>Product title ${counter('f-title', 200)}</span><textarea id="f-title" class="input" rows="2" placeholder="Brand + product type + key features"></textarea></label>
        <div class="row2">
          <label class="field"><span>Brand</span><input id="f-brand" class="input" placeholder="Generic"></label>
          <label class="field"><span>Category</span><input id="f-category" class="input" placeholder="Home & Kitchen > …"></label>
        </div>
        <div class="row3">
          <label class="field"><span>Condition</span><select id="f-condition" class="input">${CONDITIONS.map((c) => `<option>${c}</option>`).join('')}</select></label>
          <label class="field"><span>Price (USD)</span><input id="f-price" class="input" type="number" min="0" step="0.01" inputmode="decimal"></label>
          <label class="field"><span>Quantity</span><input id="f-quantity" class="input" type="number" min="0" step="1" inputmode="numeric"></label>
        </div>

        <fieldset class="bullets">
          <legend>Bullet points</legend>
          ${p.bullets
            .map(
              (_, i) => `<label class="field bullet"><span>#${i + 1} ${counter(`f-bullet-${i}`, 250)}</span><textarea id="f-bullet-${i}" class="input" rows="2"></textarea></label>`,
            )
            .join('')}
        </fieldset>

        <label class="field"><span>Description ${counter('f-description', 2000)}</span><textarea id="f-description" class="input" rows="6"></textarea></label>
        <label class="field"><span>Search terms <em>(backend keywords, bytes)</em> ${counter('f-keywords', 250, true)}</span><textarea id="f-keywords" class="input" rows="2" placeholder="space separated, no commas"></textarea></label>
        <label class="field"><span>Private notes</span><textarea id="f-notes" class="input" rows="2" placeholder="Where it is stored, defects, cost…"></textarea></label>
      </form>
    </div>`;

  const $ = (id) => document.getElementById(id);
  const fill = () => {
    FIELDS.forEach((k) => ($(`f-${k}`).value = p[k] ?? ''));
    p.bullets.forEach((b, i) => ($(`f-bullet-${i}`).value = b));
  };
  const collect = () => {
    FIELDS.forEach((k) => (p[k] = $(`f-${k}`).value));
    p.asin = p.asin.trim().toUpperCase();
    p.bullets = p.bullets.map((_, i) => $(`f-bullet-${i}`).value);
    p.updatedAt = Date.now();
  };
  const enc = new TextEncoder();
  const updateUi = () => {
    document.querySelectorAll('.counter').forEach((c) => {
      const v = $(c.dataset.for).value;
      const len = c.dataset.bytes ? enc.encode(v).length : v.length;
      c.textContent = `${len}/${c.dataset.max}`;
      c.classList.toggle('over', len > Number(c.dataset.max));
    });
    $('p-heading').textContent = p.title || 'Untitled product';
    $('amazon-link').href = amazonSearchUrl(p);
    $('btn-match-online').addEventListener('click', async () => {
      let currentPhotoUrl = '';
      if (p.images.length) {
        const b = await db.getImage(p.images[0]);
        if (b) currentPhotoUrl = URL.createObjectURL(b);
      }
      openMatchModal({
        product: p,
        currentPhotoUrl,
        matchedData: p.matchedProduct || { name: p.title, brand: p.brand, asin: p.asin, typicalPrice: p.priceHint },
        onConfirm: async () => {
          updateUi();
          fill();
          await persist();
        }
      });
    });
    const isNew = p.listingType === 'new';
    $('asin-field').hidden = isNew;
    $('listing-hint').innerHTML = isNew
      ? 'No barcode? Request a free <b>GTIN exemption</b> in Seller Central before creating a new listing.'
      : 'Paste the 10-character ASIN. In Seller Central: <b>Add Products → search ASIN → Sell this product</b>.';
    document.querySelectorAll('#status button').forEach((b) => b.classList.toggle('active', b.dataset.s === p.status));
  };
  const setSaved = (ok) => {
    const s = $('save-state');
    s.classList.toggle('saving', !ok);
    s.innerHTML = ok ? `${icon('check')} Saved` : 'Saving…';
  };
  const persist = async () => {
    await db.putProduct(p);
    setSaved(true);
  };
  const saveSoon = debounce(persist, 500);

  fill();
  updateUi();

  const onEdit = () => {
    collect();
    setSaved(false);
    updateUi();
    saveSoon();
  };
  $('details-form').addEventListener('input', onEdit);
  $('match-form').addEventListener('input', onEdit);
  $('match-form').addEventListener('change', onEdit);

  $('status').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    p.status = b.dataset.s;
    updateUi();
    persist();
    if (p.status === 'ready') toast('Marked as ready to list', 'success');
  });

  /* ----- gallery ----- */
  const drawGallery = async () => {
    const main = $('main-img');
    $('gallery-main').classList.toggle('is-empty', !p.images.length);
    if (p.images.length) {
      const b = await db.getImage(p.images[0]);
      if (b) main.src = objUrl(b);
    } else main.removeAttribute('src');

    const thumbs = $('thumbs');
    thumbs.innerHTML = p.images
      .map(
        (id, i) => `
      <div class="thumb-item ${i === 0 ? 'is-main' : ''}">
        <img data-img="${id}" alt="Photo ${i + 1}">
        <div class="thumb-actions">
          ${i > 0 ? `<button type="button" class="mini" data-main="${i}" title="Make main" aria-label="Make main photo">${icon('star')}</button>` : ''}
          <button type="button" class="mini" data-dl="${i}" title="Download" aria-label="Download photo">${icon('download')}</button>
          <button type="button" class="mini danger" data-del="${i}" title="Delete" aria-label="Delete photo">${icon('x')}</button>
        </div>
      </div>`,
      )
      .join('');
    thumbs.querySelectorAll('img[data-img]').forEach(async (img) => {
      const b = await db.getImage(img.dataset.img);
      if (b) img.src = objUrl(b);
    });
  };
  drawGallery();

  $('thumbs').addEventListener('click', async (e) => {
    const m = e.target.closest('[data-main]');
    const d = e.target.closest('[data-del]');
    const dl = e.target.closest('[data-dl]');
    if (m) {
      p.images.unshift(...p.images.splice(Number(m.dataset.main), 1));
    } else if (d) {
      if (!confirm('Delete this photo?')) return;
      const [id] = p.images.splice(Number(d.dataset.del), 1);
      await db.deleteImage(id);
    } else if (dl) {
      const i = Number(dl.dataset.dl);
      const b = await db.getImage(p.images[i]);
      const a = document.createElement('a');
      a.href = objUrl(b);
      a.download = i === 0 ? `${p.sku}.MAIN.jpg` : `${p.sku}.PT${String(i).padStart(2, '0')}.jpg`;
      a.click();
      return;
    } else return;
    await persist();
    drawGallery();
  });

  $('add-photos').addEventListener('change', async (e) => {
    const list = [...e.target.files].slice(0, MAX_PHOTOS - p.images.length);
    e.target.value = '';
    if (!list.length) return toast(`Maximum ${MAX_PHOTOS} photos per product`, 'warn');
    const removeBg = $('add-bg').checked;
    saveSettings({ removeBg });
    progress.show('Processing photos');
    try {
      const { ids } = await processFiles(list, removeBg);
      p.images.push(...ids);
      await persist();
      drawGallery();
      toast(`${ids.length} photo${ids.length > 1 ? 's' : ''} added`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      progress.hide();
    }
  });

  /* ----- AI ----- */
  $('btn-ai').addEventListener('click', async () => {
    if (!settings.geminiKey) {
      toast('Add your Gemini API key in Settings first', 'warn');
      location.hash = '#/settings';
      return;
    }
    if (!p.images.length) return toast('Add a photo first', 'warn');
    if (p.title && !confirm('Replace the current title, bullets, description and keywords?')) return;
    progress.show('Writing the listing with AI');
    progress.update('Looking at your photos…', 40);
    try {
      const blobs = (await Promise.all(p.images.slice(0, 3).map((id) => db.getImage(id)))).filter(Boolean);
      Object.assign(p, await generateListing({ images: blobs, notes: p.notes, condition: p.condition }));
      fill();
      $('price-hint').hidden = !p.priceHint;
      $('price-hint').innerHTML = `${icon('zap')} AI price hint: <b>${esc(p.priceHint)}</b>`;
      updateUi();
      await persist();
      toast('Listing written — review it before uploading', 'success');
      // Automatically prompt official product match if available
      if (p.matchedProduct && (p.matchedProduct.asin || p.matchedProduct.name)) {
        setTimeout(async () => {
          let currentPhotoUrl = '';
          if (p.images.length) {
            const b = await db.getImage(p.images[0]);
            if (b) currentPhotoUrl = URL.createObjectURL(b);
          }
          openMatchModal({
            product: p,
            currentPhotoUrl,
            matchedData: p.matchedProduct,
            onConfirm: async () => {
              updateUi();
              fill();
              await persist();
            }
          });
        }, 500);
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      progress.hide();
    }
  });

  /* ----- actions ----- */
  $('btn-label').addEventListener('click', () => printLabels([p]));
  $('btn-export-one').addEventListener('click', async () => {
    progress.show('Preparing export');
    try {
      await exportZip([p], (d, x) => progress.update(d, x));
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      progress.hide();
    }
  });
  $('btn-delete').addEventListener('click', async () => {
    if (!confirm(`Delete ${p.sku} and all its photos? This cannot be undone.`)) return;
    for (const id of p.images) await db.deleteImage(id);
    await db.deleteProduct(p.sku);
    toast('Product deleted');
    location.hash = '#/';
  });
}

/* =========================================================================
   SCAN
   ========================================================================= */
function renderScan() {
  app.innerHTML = `
    <section class="page-head fade-in">
      <p class="eyebrow">Inventory</p>
      <h1>Scan a label</h1>
      <p class="muted">Point the camera at a SnapList QR label to open that product.</p>
    </section>
    <div class="stack narrow">
      <div class="card pad scan-card fade-in">
        <div class="scanner"><video id="video" playsinline muted></video><div class="scan-frame"></div><div class="scan-line"></div></div>
        <p id="scan-status" class="muted center">Starting camera…</p>
      </div>
      <form id="manual" class="card pad row fade-in">
        <input id="manual-sku" class="input mono" placeholder="Or type a SKU, e.g. ${esc(settings.skuPrefix)}-261018-4F2K" aria-label="SKU">
        <button class="btn btn-primary" id="btn-open-sku" type="submit">Open</button>
      </form>
    </div>`;

  const video = document.getElementById('video');
  const status = document.getElementById('scan-status');

  const open = async (code) => {
    const sku = code.trim();
    const p = (await db.getProduct(sku)) || (await db.getProduct(sku.toUpperCase()));
    if (p) {
      location.hash = productUrl(p.sku);
      return true;
    }
    toast(`No product with SKU "${sku}"`, 'warn');
    return false;
  };

  const start = async () => {
    try {
      await startScanner(video, async (code) => {
        status.textContent = `Found: ${code}`;
        const ok = await open(code);
        if (!ok) setTimeout(() => location.hash === '#/scan' && start(), 1500);
      });
      status.textContent = 'Looking for a QR code…';
    } catch (e) {
      status.textContent = window.isSecureContext
        ? `Camera unavailable: ${e.message}`
        : 'The camera needs HTTPS. Open the published (https://) version of SnapList.';
    }
  };
  start();

  document.getElementById('manual').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = document.getElementById('manual-sku').value;
    if (v.trim()) open(v);
  });
}

/* =========================================================================
   SETTINGS
   ========================================================================= */
function renderSettings() {
  app.innerHTML = `
    <section class="page-head fade-in">
      <p class="eyebrow">Preferences</p>
      <h1>Settings</h1>
    </section>
    <div class="settings-grid">
      <div class="card pad stack-sm fade-in">
        <h2 class="card-title">${icon('sparkle')} AI writing <em class="muted">(optional)</em></h2>
        <p class="muted small">SnapList can use Google Gemini to write titles and descriptions from your photos. Get a free key at
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>. The key is stored only on this device.</p>
        <label class="field"><span>Gemini API key</span><input id="s-key" class="input mono" type="password" autocomplete="off" placeholder="AIza…"></label>
        <label class="field"><span>Model</span>
    <input id="s-model" class="input mono" list="models-list" placeholder="gemini-3.8-flash">
    <datalist id="models-list">
      <option value="gemini-3.8-flash"></option>
      <option value="gemini-2.0-flash"></option>
      <option value="gemini-1.5-flash"></option>
    </datalist>
  </label>
        <button class="btn btn-ghost" id="btn-test-ai" type="button">${icon('zap')} Test connection</button>
      </div>

      <div class="card pad stack-sm fade-in">
        <h2 class="card-title">${icon('qr')} Listings</h2>
        <label class="field"><span>SKU prefix</span><input id="s-prefix" class="input mono" maxlength="6"></label>
        <label class="field"><span>Amazon marketplace</span>
          <select id="s-market" class="input">${MARKETPLACES.map((m) => `<option ${m === settings.marketplace ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        ${toggle('s-bg', 'Remove background by default', 'Can be changed for each product.', settings.removeBg)}
        <label class="field" style="margin-top:12px"><span>Theme / Appearance</span><select id="s-theme" class="input"><option value="dark">Dark mode</option><option value="light">Light mode</option></select></label>
      </div>

      <div class="card pad stack-sm fade-in">
        <h2 class="card-title">${icon('upload')} Backup & transfer</h2>
        <p class="muted small">Move all products and photos to another device — for example, from the phone that takes the photos to the computer that uploads to Amazon.</p>
        <div class="row wrap">
          <button id="btn-backup" class="btn btn-secondary" type="button">${icon('download')} Download backup</button>
          <label class="btn btn-ghost" for="in-restore">${icon('upload')} Restore backup<input id="in-restore" type="file" accept=".json,application/json" hidden></label>
        </div>
      </div>

      <div class="card pad stack-sm danger-zone fade-in">
        <h2 class="card-title">${icon('trash')} Danger zone</h2>
        <p class="muted small">Deletes every product and photo stored in this browser.</p>
        <button id="btn-wipe" class="btn btn-danger" type="button">Delete all products</button>
      </div>
    </div>
    <p class="muted center small footer-note">SnapList never connects to your Amazon account. You stay in full control of what gets uploaded.</p>`;

  const $ = (id) => document.getElementById(id);
  $('s-key').value = settings.geminiKey;
  $('s-model').value = settings.geminiModel;
  $('s-prefix').value = settings.skuPrefix;

  const saved = debounce(() => toast('Settings saved', 'success'), 700);
  $('s-key').addEventListener('input', (e) => (saveSettings({ geminiKey: e.target.value.trim() }), saved()));
  $('s-model').addEventListener('input', (e) => (saveSettings({ geminiModel: e.target.value.trim() || 'gemini-3.8-flash' }), saved()));
  $('s-prefix').addEventListener('input', (e) => {
    const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    e.target.value = v;
    saveSettings({ skuPrefix: v || 'SL' });
    saved();
  });
  $('s-market').addEventListener('change', (e) => (saveSettings({ marketplace: e.target.value }), saved()));
  $('s-bg').addEventListener('change', (e) => (saveSettings({ removeBg: e.target.checked }), saved()));

  $('btn-test-ai').addEventListener('click', async () => {
    progress.show('Testing Gemini connection');
    try {
      const r = await testConnection();
      toast(`Connected ✓ (${r.slice(0, 20)})`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      progress.hide();
    }
  });
  $('btn-backup').addEventListener('click', async () => {
    progress.show('Creating backup');
    try {
      const n = await exportBackup();
      toast(`Backup with ${n} products downloaded`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      progress.hide();
    }
  });
  $('in-restore').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    progress.show('Restoring backup');
    try {
      const n = await importBackup(file);
      toast(`Restored ${n} products`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      progress.hide();
    }
  });
  $('btn-wipe').addEventListener('click', async () => {
    if (!confirm('Delete ALL products and photos from this device?')) return;
    await db.clearAll();
    toast('All data deleted');
    location.hash = '#/';
  });
}

/* =========================================================================
   ROUTER + NAV
   ========================================================================= */
const NAV = [
  ['#/', 'box', 'Products'],
  ['#/new', 'camera', 'New'],
  ['#/scan', 'scan', 'Scan'],
  ['#/settings', 'settings', 'Settings'],
];

function renderNav() {
  const links = (prefix) =>
    NAV.map(([href, ic, label]) => `<a href="${href}" class="nav-link" data-href="${href}" id="${prefix}-${label.toLowerCase()}">${icon(ic)}<span>${label}</span></a>`).join('');
  document.getElementById('topnav').innerHTML = links('nav');
  document.getElementById('tabbar').innerHTML = links('tab');
  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);
  updateThemeBtn();
}

const routes = [
  [/^#\/?$/, () => renderHome()],
  [/^#\/new$/, () => renderNew()],
  [/^#\/p\/(.+)$/, (m) => renderProduct(decodeURIComponent(m[1]))],
  [/^#\/scan$/, () => renderScan()],
  [/^#\/settings$/, () => renderSettings()],
];

async function router() {
  stopScanner();
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  const hash = location.hash || '#/';
  const route = routes.find(([re]) => re.test(hash));
  const section = route ? hash.match(/^#\/[a-z]*/)?.[0] : '#/';
  document.querySelectorAll('.nav-link').forEach((a) => {
    const h = a.dataset.href;
    a.classList.toggle('active', h === section || (h === '#/' && (section === '#/' || section === '#/p')));
  });
  window.scrollTo(0, 0);
  try {
    if (route) await route[1](hash.match(route[0]));
    else renderHome();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<section class="empty card"><h1>Something went wrong</h1><p class="muted">${esc(e.message)}</p><a class="btn btn-primary" href="#/">Go home</a></section>`;
  }
}

renderNav();
window.addEventListener('hashchange', router);
router();
navigator.storage?.persist?.();
