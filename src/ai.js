import { settings } from './settings.js';
import { toJpegBase64 } from './image.js';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

async function callGemini(parts, json = true) {
  if (!settings.geminiKey) throw new Error('Add your Gemini API key in Settings first.');
  const res = await fetch(`${ENDPOINT}/${encodeURIComponent(settings.geminiModel)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.geminiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.4, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Gemini request failed (${res.status})`);
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!text) throw new Error('The AI returned an empty answer. Try again.');
  return text;
}

function buildPrompt(notes, condition) {
  return `You are an expert Amazon marketplace copywriter. Look at the product photos and the seller's notes, then write a compliant Amazon listing in English.

Seller notes: "${notes || 'none'}"
Condition: ${condition || 'New'}

Rules:
- title: max 200 characters. Format: Brand + product type + key attributes (material, size, color, quantity). No promotional words (best, sale, free shipping, hot), no ALL CAPS, no symbols like ! $ ? { } ^ ~.
- brand: the brand visible on the product or packaging. If none is visible, use "Generic".
- bullets: exactly 5. Each starts with a short capitalized benefit phrase followed by a colon. Max 250 characters each. Only facts you can see or that the seller gave.
- description: 2-3 short plain-text paragraphs, max 1500 characters.
- keywords: space-separated search terms NOT already in the title, no commas, no competitor brand names, max 240 characters.
- category: best guess of the Amazon browse path, e.g. "Home & Kitchen > Kitchen & Dining > Utensils".
- searchQuery: 3-6 words to search Amazon for this exact product (to find an existing ASIN).
- priceHint: typical US price range like "$15-$25", or "" if unknown.
- matchedProduct: analyze the photos and brand logos carefully. If this is an identifiable commercial product, detect:
  - name: exact official product title as sold on Amazon
  - brand: brand name
  - asin: 10-character Amazon ASIN if you recognize this specific item, otherwise ""
  - typicalPrice: typical retail price like "$39.99"
  - officialSearchQuery: 3-5 specific words to find this exact product on Amazon
  - confidence: "high", "medium", or "low"
- Never invent sizes, materials or compatibility you cannot verify; leave them out instead.

Return ONLY this JSON:
{"title":"","brand":"","category":"","bullets":["","","","",""],"description":"","keywords":"","searchQuery":"","priceHint":"","matchedProduct":{"name":"","brand":"","asin":"","typicalPrice":"","officialSearchQuery":"","confidence":""}}`;
}

/** @param {{images: Blob[], notes?: string, condition?: string}} input */
export async function generateListing({ images, notes, condition }) {
  const parts = [{ text: buildPrompt(notes, condition) }];
  for (const blob of images.slice(0, 3)) {
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: await toJpegBase64(blob) } });
  }
  const text = await callGemini(parts);
  const clean = text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  const r = JSON.parse(clean);
  const bullets = Array.isArray(r.bullets) ? r.bullets.slice(0, 5) : [];
  while (bullets.length < 5) bullets.push('');
  const matched = r.matchedProduct && typeof r.matchedProduct === 'object' ? {
    name: String(r.matchedProduct.name || '').slice(0, 200),
    brand: String(r.matchedProduct.brand || ''),
    asin: String(r.matchedProduct.asin || '').trim().toUpperCase(),
    typicalPrice: String(r.matchedProduct.typicalPrice || ''),
    officialSearchQuery: String(r.matchedProduct.officialSearchQuery || r.searchQuery || ''),
    confidence: String(r.matchedProduct.confidence || 'medium'),
  } : null;

  return {
    matchedProduct: matched,
    title: String(r.title || '').slice(0, 200),
    brand: String(r.brand || ''),
    category: String(r.category || ''),
    bullets: bullets.map(String),
    description: String(r.description || ''),
    keywords: String(r.keywords || ''),
    searchQuery: String(r.searchQuery || ''),
    priceHint: String(r.priceHint || ''),
  };
}

export async function testConnection() {
  const text = await callGemini([{ text: 'Reply with the single word: OK' }], false);
  return text.trim();
}
