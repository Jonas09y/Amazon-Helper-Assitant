import { db, newId } from './db.js';
import { esc, icon, toast, progress } from './utils.js';
import { settings } from './settings.js';

let modalEl = null;

/**
 * Extracts 10-char ASIN from text or Amazon URL
 */
export function extractAsin(text) {
  if (!text) return '';
  const str = String(text).trim();
  const urlMatch = str.match(/(?:\/dp\/|\/gp\/product\/|\/product\/)([B0-9][A-Z0-9]{9})/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const rawMatch = str.match(/\b([B0-9][A-Z0-9]{9})\b/i);
  if (rawMatch) return rawMatch[1].toUpperCase();
  return '';
}

/**
 * Get Amazon image URL by ASIN
 */
export function getAmazonImageUrl(asin, size = 1200) {
  if (!asin) return '';
  return `https://images-na.ssl-images-amazon.com/images/P/${encodeURIComponent(asin)}.01._SL${size}_.jpg`;
}

/**
 * Test if an image URL loads a valid image (> 50px)
 */
export function testImageUrl(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      resolve(img.naturalWidth > 50 && img.naturalHeight > 50);
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

/**
 * Open the interactive "Is this your product?" confirmation modal
 */
export async function openMatchModal({ product, currentPhotoUrl, matchedData = {}, onConfirm }) {
  if (modalEl) modalEl.remove();

  modalEl = document.createElement('div');
  modalEl.className = 'modal-overlay fade-in';
  modalEl.id = 'match-modal';

  let currentAsin = extractAsin(matchedData.asin || product.asin || '');
  let currentImgUrl = matchedData.officialImageUrl || getAmazonImageUrl(currentAsin);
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
            <div class="compare-img-wrap" id="official-img-box">
              <div class="spinner-small" id="official-loading"></div>
              <img id="official-img" alt="Foto oficial" class="compare-img" style="display:none">
              <div id="official-not-found" class="not-found-msg" style="display:none">
                ${icon('search')}
                <span>Pega el enlace o ASIN de Amazon para ver la foto oficial</span>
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
          <label class="field-label" for="asin-input">ASIN o enlace de Amazon:</label>
          <div class="search-input-group">
            <input id="asin-input" class="input mono" type="text" placeholder="Ej: B08WPN962Y o pega el link de Amazon" value="${esc(currentAsin)}">
            <button id="btn-fetch-asin" class="btn btn-secondary" type="button">${icon('search')} Buscar foto</button>
          </div>
          <div class="search-links-row">
            <a href="${amazonSearchLink}" target="_blank" rel="noopener" class="link-small">
              ${icon('external')} Abrir búsqueda en ${esc(settings.marketplace || 'amazon.com')} ↗
            </a>
            <span class="muted small">(Copia el código ASIN o enlace del producto y pégalo aquí)</span>
          </div>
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

  async function loadOfficialImage(asinOrUrl) {
    const asin = extractAsin(asinOrUrl);
    if (!asin && !asinOrUrl.startsWith('http')) {
      officialLoading.style.display = 'none';
      officialImg.style.display = 'none';
      officialNotFound.style.display = 'flex';
      officialFound = false;
      return;
    }

    officialLoading.style.display = 'block';
    officialImg.style.display = 'none';
    officialNotFound.style.display = 'none';

    const testUrl = asin ? getAmazonImageUrl(asin, 1200) : asinOrUrl;
    const ok = await testImageUrl(testUrl);

    officialLoading.style.display = 'none';
    if (ok) {
      officialImg.src = testUrl;
      officialImg.style.display = 'block';
      officialNotFound.style.display = 'none';
      officialFound = true;
      currentImgUrl = testUrl;
      if (asin) currentAsin = asin;
    } else {
      officialImg.style.display = 'none';
      officialNotFound.style.display = 'flex';
      officialNotFound.querySelector('span').textContent = 'No se encontró foto para este ASIN. Verifica el código o prueba otro.';
      officialFound = false;
    }
  }

  // Initial load
  if (currentAsin || currentImgUrl) {
    loadOfficialImage(currentAsin || currentImgUrl);
  } else {
    officialLoading.style.display = 'none';
    officialNotFound.style.display = 'flex';
  }

  // Event handlers
  btnFetch.addEventListener('click', () => loadOfficialImage(asinInput.value));
  asinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      loadOfficialImage(asinInput.value);
    }
  });
  asinInput.addEventListener('paste', () => {
    setTimeout(() => {
      const extracted = extractAsin(asinInput.value);
      if (extracted) asinInput.value = extracted;
      loadOfficialImage(asinInput.value);
    }, 50);
  });

  const close = () => {
    modalEl.classList.remove('fade-in');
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

      // If user chose to import the official image and we have a valid image
      if (officialFound && currentImgUrl && (action === 'prepend' || action === 'replace')) {
        progress.update('Descargando foto oficial en alta resolución…', 60);
        try {
          const res = await fetch(currentImgUrl);
          const blob = await res.blob();
          const imgId = newId();
          await db.putImage(imgId, blob);

          if (action === 'replace') {
            product.images = [imgId];
          } else if (action === 'prepend') {
            product.images = [imgId, ...product.images.filter((id) => id !== imgId)].slice(0, 9);
          }
        } catch (imgErr) {
          console.warn('Could not fetch official image directly:', imgErr);
          toast('Se vinculó el ASIN (la foto oficial no pudo descargarse directamente por CORS).', 'warn');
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
