const STORAGE_KEY = 'keepinminds_items_v1';
const CATEGORIES_KEY = 'keepinminds_categories_v1';
const DELETED_KEY = 'keepinminds_deleted_v1';

function notifyDataChanged() {
  window.dispatchEvent(new CustomEvent('keepinminds:changed'));
}

export const DEFAULT_CATEGORIES = [
  { id: 'cooking', name: 'Cooking & Food', mode: 'recipe' },
  { id: 'activities', name: 'In-Person & Activities', mode: 'place' },
  { id: 'travel', name: 'Spots & Dining', mode: 'place' },
  { id: 'tech', name: 'Tech & Gear', mode: 'project' },
  { id: 'woodworking', name: 'Woodworking', mode: 'project' },
  { id: 'art', name: 'Art & Craft', mode: 'project' },
  { id: 'diy', name: 'DIY & Home', mode: 'project' },
  { id: 'fitness', name: 'Fitness & Health', mode: 'project' },
  { id: 'reading', name: 'Learning & Books', mode: 'note' },
  { id: 'other', name: 'Other', mode: 'note' }
];

const SAMPLE_ITEMS = [
  {
    id: 'sample-1',
    isSample: true,
    platform: 'tiktok',
    url: 'https://www.tiktok.com/@chef/video/7000000000001',
    author: '@wokandwhisk',
    title: '10-Minute Crispy Chili Oil Garlic Noodles',
    categoryId: 'cooking',
    notes: 'Sizzle aromatics right over the noodles for maximum crunch. Great weeknight dinner.',
    thumbnail: '',
    prepTime: '12 mins',
    servings: '2 servings',
    ingredients: [
      { text: '200g wheat knife-cut or ramen noodles', checked: false },
      { text: '3 cloves garlic, finely minced', checked: false },
      { text: '2 scallions, thinly sliced', checked: false },
      { text: '2 tbsp chili crisp / chili oil', checked: false },
      { text: '1.5 tbsp soy sauce + 1 tsp black vinegar', checked: false },
      { text: '1 tbsp neutral oil for sizzling', checked: false }
    ],
    steps: [
      'Boil noodles according to package instructions, drain well, and place in a heatproof bowl.',
      'Pile minced garlic, scallion whites, and chili flakes on top of the noodles.',
      'Heat neutral oil until shimmering and pour directly over the garlic and scallions.',
      'Stir in soy sauce, black vinegar, and chili crisp. Top with green scallions.'
    ],
    createdAt: Date.now() - 3600000 * 12
  },
  {
    id: 'sample-2',
    isSample: true,
    platform: 'instagram',
    url: 'https://www.instagram.com/reel/CxSamplePlace1/',
    author: '@localfinds',
    title: 'Jean-Talon Market & Ceramic Pop-Up',
    categoryId: 'activities',
    notes: 'Weekend ceramics pop-up + fresh pastries and local produce stalls in Little Italy.',
    thumbnail: '',
    locationName: 'Jean-Talon Market, Montreal, QC',
    price: '$15–35',
    lat: 45.5361,
    lng: -73.6149,
    visited: false,
    createdAt: Date.now() - 3600000 * 24
  },
  {
    id: 'sample-3',
    isSample: true,
    platform: 'tiktok',
    url: 'https://www.tiktok.com/@woodshop/video/7000000000002',
    author: '@grainandchisel',
    title: 'Minimalist White Oak Pegged Side Table',
    categoryId: 'woodworking',
    notes: 'No metal fasteners — uses wedged through-tenons. Finish with matte hardwax oil.',
    thumbnail: '',
    projectStatus: 'idea',
    projectCost: '~$65',
    materials: [
      { text: '4/4 White Oak board (18" x 36")', checked: false },
      { text: '1/2" Walnut dowel stock for wedges', checked: false },
      { text: 'Japanese pull saw & 1/2" chisel', checked: false },
      { text: 'PVA wood glue + 24" parallel clamps', checked: false },
      { text: 'Osmo Polyx-Oil (Matte)', checked: false }
    ],
    createdAt: Date.now() - 3600000 * 36
  },
  {
    id: 'sample-4',
    isSample: true,
    platform: 'instagram',
    url: 'https://www.instagram.com/reel/CxSampleArt2/',
    author: '@studio.linen',
    title: 'Textured Plaster Arch Wall Art',
    categoryId: 'art',
    notes: 'Mix joint compound with a splash of acrylic gesso and comb with a notched trowel.',
    thumbnail: '',
    projectStatus: 'in-progress',
    projectCost: '~$28',
    materials: [
      { text: '16x20" stretched cotton canvas', checked: true },
      { text: 'Pre-mixed lightweight joint compound', checked: true },
      { text: 'Notched tile trowel (1/4" V-notch)', checked: false },
      { text: 'Warm ochre & bone white acrylic paint', checked: false }
    ],
    createdAt: Date.now() - 3600000 * 48
  },
  {
    id: 'sample-5',
    isSample: true,
    platform: 'tiktok',
    url: 'https://www.tiktok.com/@cityeats/video/7000000000003',
    author: '@matchadiary',
    title: 'Uji Matcha Soft Serve & Hojicha Latte',
    categoryId: 'travel',
    notes: 'Ceremonial grade matcha swirl in a charcoal cone. Best right after lunch.',
    thumbnail: '',
    locationName: 'Downtown, Montreal, QC',
    price: '$8.50',
    lat: 45.4972,
    lng: -73.5789,
    visited: false,
    createdAt: Date.now() - 3600000 * 60
  }
];

export function getCategories() {
  try {
    const raw = localStorage.getItem(CATEGORIES_KEY);
    if (!raw) return [...DEFAULT_CATEGORIES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) return [...DEFAULT_CATEGORIES];
    const existingIds = new Set(parsed.map((c) => c.id));
    const missingDefaults = DEFAULT_CATEGORIES.filter((d) => !existingIds.has(d.id));
    return [...parsed, ...missingDefaults];
  } catch {
    return [...DEFAULT_CATEGORIES];
  }
}

export function addCustomCategory(name, mode) {
  const categories = getCategories();
  const id =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    Math.random().toString(36).slice(2, 5);
  const next = [...categories, { id, name: name.trim(), mode }];
  localStorage.setItem(CATEGORIES_KEY, JSON.stringify(next));
  notifyDataChanged();
  return next;
}

export function getCategoryById(id) {
  return getCategories().find((c) => c.id === id) || DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];
}

export function getItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SAMPLE_ITEMS));
      return [...SAMPLE_ITEMS];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveItem(itemData) {
  const items = getItems();
  if (itemData.id) {
    const idx = items.findIndex((i) => i.id === itemData.id);
    if (idx !== -1) {
      items[idx] = { ...items[idx], ...itemData, updatedAt: Date.now() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      notifyDataChanged();
      return items[idx];
    }
  }
  const newItem = {
    ...itemData,
    id: 'item-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  items.unshift(newItem);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return newItem;
}

export function getDeletedIds() {
  try {
    const raw = localStorage.getItem(DELETED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function deleteItem(id) {
  const items = getItems().filter((i) => i.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  const deleted = getDeletedIds();
  deleted[id] = Date.now();
  localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
  notifyDataChanged();
  return items;
}

export function clearSampleItems() {
  const items = getItems().filter((i) => !i.isSample);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return items;
}

export function toggleItemCheck(itemId, listField, index) {
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item || !Array.isArray(item[listField]) || !item[listField][index]) return;
  item[listField][index].checked = !item[listField][index].checked;
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

function ensureStepLog(item, stepIndex) {
  if (!item.stepLogs || typeof item.stepLogs !== 'object') item.stepLogs = {};
  if (!item.stepLogs[stepIndex]) {
    item.stepLogs[stepIndex] = { done: false, notes: [], photos: [] };
  }
  if (!Array.isArray(item.stepLogs[stepIndex].notes)) item.stepLogs[stepIndex].notes = [];
  if (!Array.isArray(item.stepLogs[stepIndex].photos)) item.stepLogs[stepIndex].photos = [];
  return item.stepLogs[stepIndex];
}

export function toggleStepDone(itemId, stepIndex) {
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item) return null;
  const log = ensureStepLog(item, stepIndex);
  log.done = !log.done;
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

export function addStepComment(itemId, stepIndex, text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return null;
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item) return null;
  const log = ensureStepLog(item, stepIndex);
  log.notes.push({ text: trimmed, timestamp: Date.now() });
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

export function deleteStepComment(itemId, stepIndex, noteIndex) {
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item || !item.stepLogs?.[stepIndex]?.notes) return null;
  item.stepLogs[stepIndex].notes.splice(noteIndex, 1);
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

export function addStepPhoto(itemId, stepIndex, dataUrl) {
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item || !dataUrl) return null;
  const log = ensureStepLog(item, stepIndex);
  log.photos.push(dataUrl);
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

export function deleteStepPhoto(itemId, stepIndex, photoIndex) {
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item || !item.stepLogs?.[stepIndex]?.photos) return null;
  item.stepLogs[stepIndex].photos.splice(photoIndex, 1);
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

export function addResultPhoto(itemId, dataUrl, caption = '') {
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item || !dataUrl) return null;
  if (!Array.isArray(item.resultPhotos)) item.resultPhotos = [];
  item.resultPhotos.push({ dataUrl, caption: caption.trim(), timestamp: Date.now() });
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

export function deleteResultPhoto(itemId, photoIndex) {
  const items = getItems();
  const item = items.find((i) => i.id === itemId);
  if (!item || !Array.isArray(item.resultPhotos)) return null;
  item.resultPhotos.splice(photoIndex, 1);
  item.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyDataChanged();
  return item;
}

export function getSyncSnapshot() {
  return {
    categories: getCategories(),
    items: getItems(),
    deletedIds: getDeletedIds()
  };
}

export function applySyncSnapshot(merged) {
  if (Array.isArray(merged.categories)) {
    localStorage.setItem(CATEGORIES_KEY, JSON.stringify(merged.categories));
  }
  if (Array.isArray(merged.items)) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged.items));
  }
  if (merged.deletedIds && typeof merged.deletedIds === 'object') {
    localStorage.setItem(DELETED_KEY, JSON.stringify(merged.deletedIds));
  }
}

export function exportLibraryJSON() {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      categories: getCategories(),
      items: getItems()
    },
    null,
    2
  );
}

export function importLibraryJSON(jsonText) {
  const data = JSON.parse(jsonText);
  if (Array.isArray(data.categories)) {
    localStorage.setItem(CATEGORIES_KEY, JSON.stringify(data.categories));
  }
  if (Array.isArray(data.items)) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data.items));
  } else if (Array.isArray(data)) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } else {
    throw new Error('Invalid backup format');
  }
}
