const KEY = 'snaplist.settings';

const defaults = {
  geminiKey: '',
  geminiModel: 'gemini-3.8-flash',
  skuPrefix: 'SL',
  marketplace: 'amazon.com',
  removeBg: true,
  useAi: true,
  theme: 'dark',
};

let stored = {};
try {
  stored = JSON.parse(localStorage.getItem(KEY) || '{}');
} catch {
  stored = {};
}

if (stored.geminiModel === 'gemini-2.5-flash') {
  stored.geminiModel = 'gemini-3.8-flash';
  try { localStorage.setItem(KEY, JSON.stringify(stored)); } catch {}
}

export const settings = { ...defaults, ...stored };

export function saveSettings(patch) {
  Object.assign(settings, patch);
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export const MARKETPLACES = [
  'amazon.com',
  'amazon.ca',
  'amazon.com.mx',
  'amazon.co.uk',
  'amazon.de',
  'amazon.es',
  'amazon.fr',
  'amazon.it',
];
