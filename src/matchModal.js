import { db, newId } from './db.js';
import { esc, icon, toast, progress } from './utils.js';
import { settings } from './settings.js';

let modalEl = null;

export function extractAsin(text) {
  if (!text) return '';
  const str = String(text).trim();
  const urlMatch = str.match(/(?:\/dp\/|\/gp\/product\/|\/product\/)([B0-9][A-Z0-9]{9})/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const rawMatch = str.match(/\b([B0-9][A-Z0-9]{9})\b/i);
  if (rawMatch) return rawMatch[1].toUpperCase();
  return '';
}

export function testImageUrl(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(false);
    const img = new Image();
    // no crossOrigin to allow all CDNs
    img.onload = () => {
      resolve(img.naturalWidth > 30 && img.naturalHeight > 30);
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

export async function openMatchModal({ product, currentPhotoUrl, matchedData = {}, onConfirm }) {
  if (modalEl) modalEl.remove();

  modalEl = document.createElement('div');
  modalEl.className = 'modal-overlay fade-in';
  modalEl.id = 'match-modal';

  let currentAsin = extractAsin(matchedData.asin || product.asin || '');
  let currentImgUrl = matchedData.officialImageUrl || '';
  let officialBlob = null;
  let officialFound = false;

  const searchQuery = matchedData.officialSearchQuery || matchedData.name || product.title || product.brand || '';
  const amazonSearchLink = `https://${settings.marketplace || 'amazon.com'}/s?k=${encodeURIComponent(searchQuery)}`;

  modalEl.innerHTML = `
    <div class="modal-card fade-in">
      <div class="modal-header">
        <div class="modal-title-wrap">
          <span class="modal-sparkle">${icon('sparkle')}</span>
          <div>
            <h2 class="modal-title">¿Es este tu producto?</h2>
            <p class="modal-sub">Compara tu foto con la imagen de catálogo oficial de Amazon.</p>
          </div>
        </div>
        <button class="btn-close" id="modal-close" type="button" aria-label="Cerrar">${icon('x')}</button>
      </div>

      <div class="modal-body stack-sm">
        <!-- Visual Comparison Grid -->
        <div class="compare-grid">
          <div class="compare-box">
            <span class="compare-badge">Tu foto tomada</span>
            <div class="compare-img-wrap">
              ${currentPhotoUrl ? `<img src="${currentPhotoUrl}" alt="Tu foto" class="compare-img">` : `<div class="thumb-empty">${icon('camera')}</div>`}
            </div>
          </div>
          <div class="compare-box compare-official">
            <span class="compare-badge badge-accent">Foto oficial de catálogo</span>
            <div class="compare-img-wrap" id="official-img-box" title="Arrastra una foto aquí o pega con Ctrl+V">
              <div class="spinner-small" id="official-loading" style="display:none"></div>
              <img id="official-img" alt="Foto oficial" class="compare-img" style="display:none">
              <div id="official-not-found" class="not-found-msg">
                ${icon('search')}
                <strong style="color:var(--text);font-size:0.85rem">Pega la foto o link de Amazon</strong>
                <span class="muted" style="font-size:0.75rem;line-height:1.3">
                  Abre Amazon con el enlace de abajo, copia la foto del producto y pégala aquí con <b>Ctrl + V</b>
                </span>
                <label class="btn btn-ghost btn-sm" for="in-official-file" style="margin-top:6px;font-size:0.76rem;cursor:pointer">
                  ${icon('upload')} O subir imagen
                  <input id="in-official-file" type="file" accept="image/*" hidden>
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- Product details box -->
        <div class="match-info-card">
          <div class="match-info-title" id="info-title">${esc(matchedData.name || product.title || 'Producto detectado')}</div>
          <div class="match-meta-row">
            <span class="match-brand">Marca: <strong id="info-brand">${esc(matchedData.brand || product.brand || '—')}</strong></span>
            <span class="match-price" id="info-price">${matchedData.typicalPrice ? `Precio ref: <strong>${esc(matchedData.typicalPrice)}</strong>` : ''}</span>
          </div>
        </div>

        <!-- Search / Adjust ASIN -->
        <div class="match-search-box">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <label class="field-label" for="asin-input">Link, imagen o ASIN de Amazon:</label>
            <a href="${amazonSearchLink}" target="_blank" rel="noopener" class="link-small" style="font-weight:600">
              ${icon('external')} Abrir búsqueda en Amazon ↗
            </a>
          </div>
          <div class="search-input-group">
            <input id="asin-input" class="input mono" type="text" placeholder="Pega el link del producto, link de imagen o ASIN" value="${esc(currentAsin)}">
            <button id="btn-fetch-asin" class="btn btn-secondary" type="button">${icon('search')} Cargar foto</button>
          </div>
          <p class="muted small" style="margin:0;font-size:0.76rem">
            💡 <b>Tip rápido:</b> En Amazon, haz clic derecho a la foto ➡️ <i>"Copiar dirección de la imagen"</i> y pégala arriba, o simplemente presiona <b>Ctrl+V</b>.
          </p>
        </div>

        <!-- Action Choice Options -->
        <div class="choice-section">
          <span class="field-label">¿Cómo deseas usar las fotos?</span>
          <div class="choice-list">
            <label class="choice-item">
              <input type="radio" name="photo-action" value="prepend" checked>
              <div class="choice-text">
                <strong>⭐ Agregar foto oficial como Principal (Recomendado)</strong>
                <span>Usa la foto de estudio en fondo blanco como portada de Amazon y conserva tus fotos reales como fotos secundarias.</span>
              </div>
            </label>
            <label class="choice-item">
              <input type="radio" name="photo-action" value="replace">
              <div class="choice-text">
                <strong>🔄 Reemplazar foto por la oficial</strong>
                <span>Usa únicamente la foto de catálogo de alta resolución (ideal para producto nuevo en caja).</span>
              </div>
            </label>
            <label class="choice-item">
              <input type="radio" name="photo-action" value="asin_only">
              <div class="choice-text">
                <strong>🏷️ Solo vincular el ASIN</strong>
                <span>Asigna el código ASIN al producto pero conserva tus fotos exactamente como están.</span>
              </div>
            </label>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button id="btn-cancel-match" class="btn btn-ghost" type="button">No, usar solo mis fotos</button>
        <button id="btn-confirm-match" class="btn btn-primary" type="button">${icon('check')} ¡Sí, confirmar y aplicar!</button>
      </div>
    </div>
  `;

  document.body.appendChild(modalEl);

  const officialImg = modalEl.querySelector('#official-img');
  const officialLoading = modalEl.querySelector('#official-loading');
  const officialNotFound = modalEl.querySelector('#official-not-found');
  const asinInput = modalEl.querySelector('#asin-input');
  const btnFetch = modalEl.querySelector('#btn-fetch-asin');
  const fileInput = modalEl.querySelector('#in-official-file');
  const officialBox = modalEl.querySelector('#official-img-box');

  function showOfficialBlob(blob) {
    officialBlob = blob;
    officialLoading.style.display = 'none';
    officialNotFound.style.display = 'none';
    officialImg.src = URL.createObjectURL(blob);
    officialImg.style.display = 'block';
    officialFound = true;
  }

  async function loadOfficialImage(val) {
    if (!val) return;
    const trimmed = String(val).trim();

    officialLoading.style.display = 'block';
    officialImg.style.display = 'none';
    officialNotFound.style.display = 'none';

    // 1. If it's a direct image URL (e.g. from m.media-amazon.com or any https://...)
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const isImg = await testImageUrl(trimmed);
      if (isImg) {
        currentImgUrl = trimmed;
        officialLoading.style.display = 'none';
        officialImg.src = trimmed;
        officialImg.style.display = 'block';
        officialFound = true;
        const asin = extractAsin(trimmed);
        if (asin) currentAsin = asin;
        return;
      }
    }

    // 2. If it's an ASIN
    const asin = extractAsin(trimmed);
    if (asin) {
      currentAsin = asin;
      // Try to load
      const testUrl = `https://images-na.ssl-images-amazon.com/images/P/${asin}.01._SL800_.jpg`;
      const ok = await testImageUrl(testUrl);
      officialLoading.style.display = 'none';
      if (ok) {
        currentImgUrl = testUrl;
        officialImg.src = testUrl;
        officialImg.style.display = 'block';
        officialFound = true;
        return;
      }
    }

    // Not found
    officialLoading.style.display = 'none';
    officialImg.style.display = 'none';
    officialNotFound.style.display = 'flex';
    officialFound = false;
  }

  // Handle file input
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) showOfficialBlob(file);
  });

  // Handle Drag & Drop
  officialBox.addEventListener('dragover', (e) => {
    e.preventDefault();
    officialBox.style.borderColor = 'var(--accent)';
  });
  officialBox.addEventListener('dragleave', () => {
    officialBox.style.borderColor = '';
  });
  officialBox.addEventListener('drop', (e) => {
    e.preventDefault();
    officialBox.style.borderColor = '';
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      showOfficialBlob(file);
    } else {
      const text = e.dataTransfer.getData('text');
      if (text) {
        asinInput.value = text;
        loadOfficialImage(text);
      }
    }
  });

  // Handle Paste (Ctrl + V anywhere in modal)
  modalEl.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (items) {
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            showOfficialBlob(blob);
            toast('Imagen pegada desde el portapapeles', 'success');
            return;
          }
        }
      }
    }
    const text = e.clipboardData?.getData('text');
    if (text) {
      setTimeout(() => loadOfficialImage(asinInput.value || text), 50);
    }
  });

  // Initial load if ASIN or Image URL available
  if (currentImgUrl) {
    loadOfficialImage(currentImgUrl);
  }

  btnFetch.addEventListener('click', () => loadOfficialImage(asinInput.value));
  asinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      loadOfficialImage(asinInput.value);
    }
  });

  const close = () => {
    modalEl.remove();
    modalEl = null;
  };

  modalEl.querySelector('#modal-close').addEventListener('click', close);
  modalEl.querySelector('#btn-cancel-match').addEventListener('click', close);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) close();
  });

  // Confirm action
  modalEl.querySelector('#btn-confirm-match').addEventListener('click', async () => {
    const finalAsin = extractAsin(asinInput.value) || currentAsin;
    const action = modalEl.querySelector('input[name="photo-action"]:checked')?.value || 'prepend';

    progress.show('Aplicando fotos y datos oficiales');
    try {
      if (finalAsin) {
        product.asin = finalAsin;
        product.listingType = 'match';
      }

      if (matchedData.typicalPrice && !product.price) {
        const numPrice = parseFloat(matchedData.typicalPrice.replace(/[^0-9.]/g, ''));
        if (numPrice) product.price = numPrice;
      }

      // If user chose to import the official image
      if (officialFound && (action === 'prepend' || action === 'replace')) {
        progress.update('Guardando foto oficial en el catálogo…', 60);
        let blobToSave = officialBlob;

        if (!blobToSave && currentImgUrl) {
          try {
            const res = await fetch(currentImgUrl);
            blobToSave = await res.blob();
          } catch (e) {
            console.warn('Could not fetch directly, using canvas drawing:', e);
            // Draw into offscreen canvas to convert image to blob if CORS allows
            const img = new Image();
            img.crossOrigin = 'anonymous';
            await new Promise((res, rej) => {
              img.onload = res;
              img.onerror = rej;
              img.src = currentImgUrl;
            });
            const c = document.createElement('canvas');
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0);
            blobToSave = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
          }
        }

        if (blobToSave) {
          const imgId = newId();
          await db.putImage(imgId, blobToSave);

          if (action === 'replace') {
            product.images = [imgId];
          } else if (action === 'prepend') {
            product.images = [imgId, ...product.images.filter((id) => id !== imgId)].slice(0, 9);
          }
        }
      }

      await db.putProduct(product);
      close();
      toast('¡Producto y fotos oficiales confirmados!', 'success');
      if (typeof onConfirm === 'function') onConfirm(product);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      progress.hide();
    }
  });
}
