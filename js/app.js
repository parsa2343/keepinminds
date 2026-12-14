import {
  getCategories,
  addCustomCategory,
  getCategoryById,
  getItems,
  saveItem,
  deleteItem,
  clearSampleItems,
  toggleItemCheck,
  toggleStepDone,
  addStepComment,
  deleteStepComment,
  addStepPhoto,
  deleteStepPhoto,
  addResultPhoto,
  deleteResultPhoto,
  getSyncSnapshot,
  applySyncSnapshot,
  exportLibraryJSON,
  importLibraryJSON
} from './store.js';
import {
  extractUrlFromText,
  detectPlatform,
  inferCategoryFromText,
  extractPriceFromText,
  fetchLinkMetadata,
  getScreenshotUrl,
  parseCaptionDetails,
  geocodeLocation
} from './parser.js';
import { initOrRefreshMap, focusMapItem, renderDetailMiniMap } from './map.js';
import { getGeminiKey, setGeminiKey, testGeminiConnection, analyzeItemWithGemini } from './gemini.js';
import {
  getSyncToken,
  setSyncToken,
  setSyncGistId,
  getLastSyncAt,
  isSyncConfigured,
  pullAndMergeSync,
  pushSyncState
} from './sync.js';

// State
let currentView = 'library';
let activeCategoryFilter = 'all';
let activePlatformFilter = 'all';
let searchQuery = '';
let mapCategoryFilter = 'all';
let deferredInstallPrompt = null;
let pendingGeminiCallback = null;

// Helpers
const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function platformLabel(platform) {
  if (platform === 'tiktok') return 'TikTok';
  if (platform === 'instagram') return 'Instagram';
  if (platform === 'reddit') return 'Reddit';
  if (platform === 'youtube') return 'YouTube';
  return 'Link';
}

// Service Worker & PWA Install
function initPWA() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    $('btn-install-app')?.classList.remove('hidden');
    $('btn-install-card')?.classList.remove('hidden');
  });

  const handleInstall = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('KeepInMinds installed!');
      $('btn-install-app')?.classList.add('hidden');
      $('btn-install-card')?.classList.add('hidden');
    }
    deferredInstallPrompt = null;
  };

  $('btn-install-app')?.addEventListener('click', handleInstall);
  $('btn-install-card')?.addEventListener('click', handleInstall);

  // Set Share Shortcut URL display dynamically to current origin + pathname
  const baseUrl = window.location.origin + window.location.pathname;
  const shortcutEl = $('ios-shortcut-url');
  if (shortcutEl) {
    shortcutEl.textContent = `${baseUrl}?url=`;
  }
}

// Navigation
function switchView(viewName) {
  currentView = viewName;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-active'));
  $(`view-${viewName}`)?.classList.add('is-active');

  document.querySelectorAll('.nav-tab, .mobile-nav-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === viewName);
  });

  if (viewName === 'map') {
    renderMapView();
  } else if (viewName === 'recipes') {
    renderRecipesView();
  } else if (viewName === 'library') {
    renderLibrary();
  }
}

// Render Category Pills & Selectors
function renderCategoryControls() {
  const categories = getCategories();
  const items = getItems();

  // Library pills
  const pillsEl = $('category-pills');
  const counts = {};
  items.forEach((i) => {
    counts[i.categoryId] = (counts[i.categoryId] || 0) + 1;
  });

  pillsEl.innerHTML = `
    <button type="button" class="cat-pill ${activeCategoryFilter === 'all' ? 'is-active' : ''}" data-cat="all">
      All <span class="cat-pill-count">${items.length}</span>
    </button>
    ${categories
      .map(
        (c) => `
      <button type="button" class="cat-pill ${activeCategoryFilter === c.id ? 'is-active' : ''}" data-cat="${escapeHtml(c.id)}">
        ${escapeHtml(c.name)} <span class="cat-pill-count">${counts[c.id] || 0}</span>
      </button>
    `
      )
      .join('')}
  `;

  pillsEl.querySelectorAll('.cat-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategoryFilter = btn.dataset.cat;
      renderCategoryControls();
      renderLibrary();
    });
  });

  // Modal category select
  const formSelect = $('field-category');
  const prevVal = formSelect.value;
  formSelect.innerHTML = categories
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
    .join('');
  if (prevVal && categories.some((c) => c.id === prevVal)) {
    formSelect.value = prevVal;
  }

  // Map category filter
  const mapSelect = $('map-category-filter');
  const placeCats = categories.filter((c) => c.mode === 'place');
  mapSelect.innerHTML = `
    <option value="all">All Places</option>
    ${placeCats.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
  `;
  mapSelect.value = mapCategoryFilter;
}

function getCategoryIcon(cat) {
  const id = cat?.id || '';
  const mode = cat?.mode || 'note';
  if (id === 'cooking' || mode === 'recipe') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`;
  }
  if (id === 'activities' || id === 'travel' || mode === 'place') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
  }
  if (id === 'tech') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>`;
  }
  if (id === 'woodworking') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 11.7-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91"/></svg>`;
  }
  if (id === 'art') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`;
  }
  if (id === 'diy') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
  }
  if (id === 'fitness') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m6.5 6.5 11 11"/><path d="m21 21-1-1"/><path d="m3 3 1 1"/><path d="m18 22 4-4"/><path d="m2 6 4-4"/><path d="m3 10 7-7"/><path d="m14 21 7-7"/></svg>`;
  }
  if (id === 'reading') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`;
  }
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
}

// Card Template (Small App-Icon Box)
function buildCardHTML(item) {
  const cat = getCategoryById(item.categoryId);
  const modeClass = `mode-${cat.mode}`;
  const plat = item.platform || detectPlatform(item.url);
  const priceOrCost = item.price || item.projectCost || '';
  const iconSvg = getCategoryIcon(cat).replace('width="20" height="20"', 'width="28" height="28"');

  return `
    <article class="save-card" data-item-id="${escapeHtml(item.id)}" role="button" tabindex="0" aria-label="${escapeHtml(item.title)} (${escapeHtml(cat.name)})">
      <div class="app-icon-box ${modeClass}">
        ${iconSvg}
        <span class="app-icon-badge is-${plat}">${platformLabel(plat)}</span>
        ${priceOrCost ? `<span class="app-icon-price">${escapeHtml(priceOrCost)}</span>` : ''}
      </div>
      <h3 class="card-title">${escapeHtml(item.title)}</h3>
    </article>
  `;
}

function attachCardListeners(container) {
  container.querySelectorAll('.save-card').forEach((card) => {
    card.addEventListener('click', () => {
      openDetailModal(card.dataset.itemId);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDetailModal(card.dataset.itemId);
      }
    });
  });
}

// Render Library
function renderLibrary() {
  const items = getItems();
  const hasSamples = items.some((i) => i.isSample);
  $('sample-banner').classList.toggle('hidden', !hasSamples);

  const placeItems = items.filter((i) => getCategoryById(i.categoryId).mode === 'place' && typeof i.lat === 'number');
  $('map-count-badge').textContent = placeItems.length;

  const filtered = items.filter((item) => {
    if (activeCategoryFilter !== 'all' && item.categoryId !== activeCategoryFilter) return false;
    const plat = item.platform || detectPlatform(item.url);
    if (activePlatformFilter !== 'all') {
      if (activePlatformFilter === 'other' && ['tiktok', 'instagram', 'reddit', 'youtube'].includes(plat)) return false;
      if (activePlatformFilter !== 'other' && plat !== activePlatformFilter) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = [
        item.title,
        item.notes,
        item.originalQuestion,
        item.topComment,
        item.author,
        item.locationName,
        item.price,
        ...(item.ingredients || []).map((x) => x.text),
        ...(item.materials || []).map((x) => x.text)
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const grid = $('cards-grid');
  const empty = $('library-empty');

  if (!filtered.length) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
  } else {
    empty.classList.add('hidden');
    grid.innerHTML = filtered.map(buildCardHTML).join('');
    attachCardListeners(grid);
  }
}

// Render Recipes View
function renderRecipesView() {
  const items = getItems().filter((i) => getCategoryById(i.categoryId).mode === 'recipe');
  const grid = $('recipes-grid');
  const empty = $('recipes-empty');

  if (!items.length) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
  } else {
    empty.classList.add('hidden');
    grid.innerHTML = items.map(buildCardHTML).join('');
    attachCardListeners(grid);
  }
}

// Render Map View
function renderMapView() {
  const items = getItems().filter((item) => {
    const cat = getCategoryById(item.categoryId);
    if (cat.mode !== 'place') return false;
    if (mapCategoryFilter !== 'all' && item.categoryId !== mapCategoryFilter) return false;
    return true;
  });

  const pinned = items.filter((i) => typeof i.lat === 'number' && !Number.isNaN(i.lat));
  $('map-places-summary').textContent = `${pinned.length} pinned spot${pinned.length === 1 ? '' : 's'}`;

  const listEl = $('map-places-list');
  if (!items.length) {
    listEl.innerHTML = `<div class="muted-text" style="padding:16px;text-align:center;">No in-person places saved yet. Add an Activity or Spot to pin it on the map!</div>`;
  } else {
    listEl.innerHTML = items
      .map(
        (item) => `
      <div class="map-place-item" data-place-id="${escapeHtml(item.id)}">
        <div class="map-place-top">
          <span class="map-place-title">${escapeHtml(item.title)}</span>
          ${item.price ? `<span class="map-place-price">${escapeHtml(item.price)}</span>` : ''}
        </div>
        <div class="muted-text" style="font-size:0.8rem;">
          ${item.locationName ? `📍 ${escapeHtml(item.locationName)}` : 'No coordinates yet'}
          ${item.visited ? ' · ✓ Visited' : ''}
        </div>
      </div>
    `
      )
      .join('');

    listEl.querySelectorAll('.map-place-item').forEach((el) => {
      el.addEventListener('click', () => {
        listEl.querySelectorAll('.map-place-item').forEach((x) => x.classList.remove('is-selected'));
        el.classList.add('is-selected');
        const id = el.dataset.placeId;
        const found = items.find((i) => i.id === id);
        if (found && typeof found.lat === 'number') {
          focusMapItem(id);
        } else {
          openDetailModal(id);
        }
      });
    });
  }

  initOrRefreshMap('places-map', pinned, getCategoryById, openDetailModal);
}

// Add / Edit Modal Logic
function updateConditionalFieldsets() {
  const cat = getCategoryById($('field-category').value);
  const isReddit =
    detectPlatform($('field-url').value) === 'reddit' ||
    Boolean($('field-original-question').value.trim()) ||
    Boolean($('field-top-comment').value.trim());

  $('fieldset-place').classList.toggle('hidden', cat.mode !== 'place');
  $('fieldset-recipe').classList.toggle('hidden', cat.mode !== 'recipe');
  $('fieldset-project').classList.toggle('hidden', cat.mode !== 'project');
  $('fieldset-reddit').classList.toggle('hidden', !isReddit);
}

function openItemModal(prefill = {}) {
  $('item-form').reset();
  $('field-id').value = prefill.id || '';
  $('item-modal-title').textContent = prefill.id ? 'Edit Saved Link' : 'Save Link to KeepInMinds';

  $('field-url').value = prefill.url || '';
  $('field-title').value = prefill.title || '';
  $('field-notes').value = prefill.notes || '';
  $('field-thumbnail').value = prefill.thumbnail || '';
  $('field-author').value = prefill.author || '';

  // Reddit / Q&A fields
  $('field-original-question').value = prefill.originalQuestion || '';
  $('field-top-comment').value = prefill.topComment || '';
  $('field-top-comment-author').value = prefill.topCommentAuthor || '';

  const categories = getCategories();
  if (prefill.categoryId && categories.some((c) => c.id === prefill.categoryId)) {
    $('field-category').value = prefill.categoryId;
  } else {
    $('field-category').value = categories[0].id;
  }

  // Place fields
  $('field-location-search').value = '';
  $('geocode-results').classList.add('hidden');
  $('field-location-name').value = prefill.locationName || '';
  $('field-price').value = prefill.price || '';
  $('field-lat').value = typeof prefill.lat === 'number' ? prefill.lat : '';
  $('field-lng').value = typeof prefill.lng === 'number' ? prefill.lng : '';
  $('field-visited').checked = Boolean(prefill.visited);

  // Recipe fields
  $('field-prep-time').value = prefill.prepTime || '';
  $('field-servings').value = prefill.servings || '';
  $('field-ingredients').value = (prefill.ingredients || []).map((i) => i.text).join('\n');
  $('field-steps').value = (prefill.steps || []).join('\n');

  // Project fields
  $('field-project-status').value = prefill.projectStatus || 'idea';
  $('field-project-cost').value = prefill.projectCost || '';
  $('field-materials').value = (prefill.materials || []).map((m) => m.text).join('\n');

  updatePreviewStrip();
  updateConditionalFieldsets();
  $('item-modal-backdrop').classList.remove('hidden');

  if (prefill.notes && !prefill.id) {
    applySmartCaptionSplit(prefill.notes, { forceCategory: true });
  }

  if (prefill.url && !prefill.id && (!prefill.title || prefill.title === 'Instagram Reel')) {
    runAutoFill();
  }
}

function applySmartCaptionSplit(rawCaption, { forceCategory = false } = {}) {
  if (!rawCaption || !rawCaption.trim()) return false;
  const parsed = parseCaptionDetails(rawCaption);

  const guessedCat = inferCategoryFromText(rawCaption);
  if (guessedCat && (forceCategory || !$('field-id').value)) {
    $('field-category').value = guessedCat;
    updateConditionalFieldsets();
  }

  const guessedPrice = extractPriceFromText(rawCaption);
  if (guessedPrice && !$('field-price').value) {
    $('field-price').value = guessedPrice;
  }

  if (parsed.suggestedTitle && (!$('field-title').value || $('field-title').value === 'Instagram Reel')) {
    $('field-title').value = parsed.suggestedTitle;
  }

  const cat = getCategoryById($('field-category').value);
  let extractedCount = 0;

  if (parsed.ingredients.length && !$('field-ingredients').value.trim()) {
    $('field-ingredients').value = parsed.ingredients.join('\n');
    extractedCount += parsed.ingredients.length;
  }
  if (parsed.steps.length && !$('field-steps').value.trim()) {
    $('field-steps').value = parsed.steps.join('\n');
    extractedCount += parsed.steps.length;
  }
  if (parsed.materials.length && !$('field-materials').value.trim()) {
    $('field-materials').value = parsed.materials.join('\n');
    extractedCount += parsed.materials.length;
  }

  // Keep clean description; if non-recipe project had numbered steps, keep them formatted in description
  if (cat.mode !== 'recipe' && parsed.steps.length) {
    const formattedSteps = parsed.steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
    $('field-notes').value = [parsed.description, `Steps:\n${formattedSteps}`].filter(Boolean).join('\n\n');
  } else {
    $('field-notes').value = parsed.description || rawCaption.replace(/https?:\/\/[^\s<>"']+/gi, '').trim();
  }

  return extractedCount > 0;
}

function closeItemModal() {
  $('item-modal-backdrop').classList.add('hidden');
}

function updatePreviewStrip() {
  const thumb = $('field-thumbnail').value;
  const author = $('field-author').value;
  const url = $('field-url').value;
  const strip = $('form-preview-strip');

  if (thumb || author) {
    strip.classList.remove('hidden');
    const plat = detectPlatform(url);
    $('form-preview-platform').textContent = platformLabel(plat);
    $('form-preview-platform').className = `platform-pill is-${plat}`;
    $('form-preview-author').textContent = author || '';
    const img = $('form-preview-thumb');
    if (thumb) {
      img.src = thumb;
      img.classList.remove('hidden');
    } else {
      img.classList.add('hidden');
    }
  } else {
    strip.classList.add('hidden');
  }
}

async function runAutoFill() {
  const rawUrl = $('field-url').value.trim();
  const cleanUrl = extractUrlFromText(rawUrl);
  if (!cleanUrl) {
    showToast('Please paste a valid TikTok or Instagram URL first.');
    return;
  }
  $('field-url').value = cleanUrl;
  $('meta-status').textContent = 'Fetching link details...';

  const meta = await fetchLinkMetadata(cleanUrl);
  if (meta.thumbnail) $('field-thumbnail').value = meta.thumbnail;
  if (meta.author) $('field-author').value = meta.author;
  if (meta.originalQuestion && !$('field-original-question').value) {
    $('field-original-question').value = meta.originalQuestion;
  }
  if (meta.topComment && !$('field-top-comment').value) {
    $('field-top-comment').value = meta.topComment;
  }
  if (meta.topCommentAuthor) {
    $('field-top-comment-author').value = meta.topCommentAuthor;
  }

  const captionSource = meta.notes || $('field-notes').value || meta.title;
  if (captionSource) {
    applySmartCaptionSplit(captionSource, { forceCategory: true });
  }
  if (meta.title && !$('field-title').value) {
    $('field-title').value = meta.title;
  }

  // Also infer category from title/originalQuestion if notes were empty
  const fallbackCat = inferCategoryFromText(`${$('field-title').value} ${$('field-original-question').value} ${$('field-top-comment').value}`);
  if (fallbackCat && !$('field-id').value) {
    $('field-category').value = fallbackCat;
  }

  updateConditionalFieldsets();
  updatePreviewStrip();
  $('meta-status').textContent =
    meta.platform === 'reddit' && (meta.topComment || meta.originalQuestion)
      ? 'Fetched Reddit question, top comment & still image!'
      : meta.thumbnail
        ? 'Fetched still image, caption & auto-detected category!'
        : 'Link parsed! Paste any caption below to auto-separate instructions.';
}

function compressImageFile(file, maxDim = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formatShortTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function renderProgressTrackerHTML(item, cat) {
  const matList = cat.mode === 'recipe' ? item.ingredients || [] : item.materials || [];
  const matTotal = matList.length;
  const matDone = matList.filter((m) => m.checked).length;

  const stepsList = item.steps || [];
  const stepTotal = stepsList.length;
  const stepDone = stepsList.filter((_, idx) => item.stepLogs?.[idx]?.done).length;

  const total = matTotal + stepTotal;
  if (!total) return '';
  const done = matDone + stepDone;
  const pct = Math.round((done / total) * 100);

  return `
    <div class="progress-tracker-box" id="detail-progress-box">
      <div class="progress-tracker-head">
        <span>Project Progress</span>
        <span class="progress-pct">${pct}% (${done}/${total})</span>
      </div>
      <div class="progress-bar-track">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>
      <div class="progress-breakdown">
        ${matTotal ? `<span>${cat.mode === 'recipe' ? 'Ingredients' : 'Materials'}: ${matDone}/${matTotal}</span>` : ''}
        ${stepTotal ? `<span>Steps: ${stepDone}/${stepTotal}</span>` : ''}
      </div>
    </div>
  `;
}

function renderStepsTrackerHTML(item) {
  const steps = item.steps || [];
  if (!steps.length) return '';

  const cards = steps
    .map((stepText, idx) => {
      const log = item.stepLogs?.[idx] || { done: false, notes: [], photos: [] };
      const notesHTML = (log.notes || [])
        .map(
          (n, nIdx) => `
        <div class="step-comment-item">
          <div>
            <span>${escapeHtml(n.text)}</span>
            <span class="step-comment-time">${formatShortTime(n.timestamp)}</span>
          </div>
          <button type="button" class="step-comment-del" data-del-comment="${idx}:${nIdx}" title="Remove note">&times;</button>
        </div>
      `
        )
        .join('');

      const photosHTML = (log.photos || [])
        .map(
          (src, pIdx) => `
        <div class="photo-thumb-wrap">
          <img src="${src}" alt="Step ${idx + 1} photo" class="zoomable-photo" />
          <button type="button" class="photo-del-btn" data-del-step-photo="${idx}:${pIdx}" title="Remove photo">&times;</button>
        </div>
      `
        )
        .join('');

      return `
        <div class="step-tracker-card ${log.done ? 'is-done' : ''}" data-step-idx="${idx}">
          <label class="step-tracker-header">
            <input type="checkbox" data-step-done="${idx}" ${log.done ? 'checked' : ''} />
            <span class="step-tracker-text"><strong>${idx + 1}.</strong> ${escapeHtml(stepText)}</span>
          </label>
          ${notesHTML ? `<div class="step-comments-list">${notesHTML}</div>` : ''}
          ${photosHTML ? `<div class="photo-strip-grid">${photosHTML}</div>` : ''}
          <div class="step-controls-row">
            <input type="text" class="step-comment-input" data-step-input="${idx}" placeholder="Note what you did differently..." />
            <button type="button" class="btn btn-secondary btn-sm" data-add-comment="${idx}">Add Note</button>
            <label class="btn btn-ghost btn-sm" style="cursor:pointer;">
              + Photo
              <input type="file" accept="image/*" class="sr-only" data-step-photo="${idx}" />
            </label>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="checklist-box">
      <h3>Step-by-Step Guide &amp; Log</h3>
      <div class="steps-tracker-list">${cards}</div>
    </div>
  `;
}

function renderResultsGalleryHTML(item) {
  const photos = item.resultPhotos || [];
  const thumbs = photos
    .map(
      (p, idx) => `
    <div class="photo-thumb-wrap">
      <img src="${p.dataUrl}" alt="Final result photo ${idx + 1}" class="zoomable-photo" />
      <button type="button" class="photo-del-btn" data-del-result-photo="${idx}" title="Remove photo">&times;</button>
    </div>
  `
    )
    .join('');

  return `
    <div class="checklist-box">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
        <h3 style="margin:0;">Final Results</h3>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
          + Upload Result Photo
          <input type="file" accept="image/*" class="sr-only" id="input-result-photo" />
        </label>
      </div>
      ${
        thumbs
          ? `<div class="result-photos-grid">${thumbs}</div>`
          : `<p class="muted-text" style="margin:0;font-size:0.84rem;">Upload photos of your finished project or dish here.</p>`
      }
    </div>
  `;
}

// Detail Modal
function openDetailModal(itemId) {
  const item = getItems().find((i) => i.id === itemId);
  if (!item) return;

  const cat = getCategoryById(item.categoryId);
  const plat = item.platform || detectPlatform(item.url);

  $('detail-badges').innerHTML = `
    <span class="platform-pill is-${plat}">${platformLabel(plat)}</span>
    <span class="cat-tag mode-${cat.mode}">${escapeHtml(cat.name)}</span>
    ${item.price || item.projectCost ? `<span class="price-pill">${escapeHtml(item.price || item.projectCost)}</span>` : ''}
  `;

  let modeSection = '';
  const progressHTML = renderProgressTrackerHTML(item, cat);
  const stepsTrackerHTML = renderStepsTrackerHTML(item);

  if (cat.mode === 'recipe') {
    const ingredientsHTML = (item.ingredients || [])
      .map(
        (ing, idx) => `
      <li>
        <label>
          <input type="checkbox" data-check-field="ingredients" data-check-idx="${idx}" ${ing.checked ? 'checked' : ''} />
          <span>${escapeHtml(ing.text)}</span>
        </label>
      </li>
    `
      )
      .join('');

    modeSection = `
      ${
        item.prepTime || item.servings
          ? `<div class="detail-meta-pills">
              ${item.prepTime ? `<span class="cat-tag">⏱ ${escapeHtml(item.prepTime)}</span>` : ''}
              ${item.servings ? `<span class="cat-tag">🍽 ${escapeHtml(item.servings)}</span>` : ''}
            </div>`
          : ''
      }
      ${progressHTML}
      ${
        ingredientsHTML
          ? `<div class="checklist-box">
              <h3>Ingredients</h3>
              <ul class="checklist-items">${ingredientsHTML}</ul>
            </div>`
          : ''
      }
      ${stepsTrackerHTML}
      ${renderResultsGalleryHTML(item)}
    `;
  } else if (cat.mode === 'place') {
    const hasCoords = typeof item.lat === 'number' && !Number.isNaN(item.lat);
    modeSection = `
      <div class="checklist-box">
        <h3>In-Person Details</h3>
        <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:0.92rem;">
          ${item.locationName ? `<div><strong>Location:</strong> ${escapeHtml(item.locationName)}</div>` : ''}
          ${item.price ? `<div><strong>Price:</strong> ${escapeHtml(item.price)}</div>` : ''}
          <div><strong>Status:</strong> ${item.visited ? '✓ Visited' : 'Want to go'}</div>
        </div>
      </div>
      ${hasCoords ? `<div id="detail-minimap" class="detail-minimap"></div>` : ''}
    `;
  } else if (cat.mode === 'project') {
    const materialsHTML = (item.materials || [])
      .map(
        (mat, idx) => `
      <li>
        <label>
          <input type="checkbox" data-check-field="materials" data-check-idx="${idx}" ${mat.checked ? 'checked' : ''} />
          <span>${escapeHtml(mat.text)}</span>
        </label>
      </li>
    `
      )
      .join('');
    modeSection = `
      ${progressHTML}
      ${
        materialsHTML
          ? `<div class="checklist-box">
              <h3>Tools &amp; Materials</h3>
              <ul class="checklist-items">${materialsHTML}</ul>
            </div>`
          : ''
      }
      ${stepsTrackerHTML}
      ${renderResultsGalleryHTML(item)}
    `;
  } else {
    modeSection = `
      ${progressHTML}
      ${stepsTrackerHTML}
      ${item.steps?.length || item.resultPhotos?.length ? renderResultsGalleryHTML(item) : ''}
    `;
  }

  const redditSection =
    item.originalQuestion || item.topComment
      ? `<div class="checklist-box" style="border-left:3px solid #D94E1F;">
          ${
            item.originalQuestion
              ? `<div style="margin-bottom:${item.topComment ? '12px' : '0'};">
                  <h3>Original Question</h3>
                  <p style="margin:0;font-weight:600;">${escapeHtml(item.originalQuestion)}</p>
                </div>`
              : ''
          }
          ${
            item.topComment
              ? `<div>
                  <h3>Top Comment ${item.topCommentAuthor ? `· ${escapeHtml(item.topCommentAuthor)}` : ''}</h3>
                  <p style="margin:0;white-space:pre-line;font-size:0.92rem;">${escapeHtml(item.topComment)}</p>
                </div>`
              : ''
          }
        </div>`
      : '';

  const hasCoords = typeof item.lat === 'number' && !Number.isNaN(item.lat) && typeof item.lng === 'number' && !Number.isNaN(item.lng);
  const placeSection =
    cat.mode === 'place' || hasCoords
      ? `<div class="checklist-box">
          <h3>Location</h3>
          <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:0.92rem;">
            ${item.locationName ? `<div><strong>Place:</strong> ${escapeHtml(item.locationName)}</div>` : ''}
            ${item.price ? `<div><strong>Price:</strong> ${escapeHtml(item.price)}</div>` : ''}
            ${cat.mode === 'place' ? `<div><strong>Status:</strong> ${item.visited ? '✓ Visited' : 'Want to go'}</div>` : ''}
          </div>
        </div>
        ${hasCoords ? `<div id="detail-minimap" class="detail-minimap"></div>` : ''}`
      : '';

  $('detail-body').innerHTML = `
    <div class="${item.thumbnail ? 'detail-hero' : ''}">
      ${item.thumbnail ? `<img src="${escapeHtml(item.thumbnail)}" alt="" class="detail-thumb" onerror="this.style.display='none'" />` : ''}
      <div>
        <h2 class="detail-title" id="detail-title">${escapeHtml(item.title)}</h2>
        ${item.author ? `<p class="muted-text" style="margin:0 0 10px;">Saved from ${escapeHtml(item.author)}</p>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Open Original Post ↗</a>
          ${
            hasCoords
              ? `<a href="https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Google Maps Directions ↗</a>`
              : ''
          }
        </div>
        ${item.notes ? `<p style="margin:0;white-space:pre-line;">${escapeHtml(item.notes)}</p>` : ''}
      </div>
    </div>
    ${redditSection}
    ${cat.mode === 'place' ? '' : modeSection}
    ${placeSection}
    <div class="detail-actions-bar">
      <button type="button" class="btn btn-danger-ghost btn-sm" id="btn-detail-delete">Delete</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-gemini">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>
          <span>Expand Steps with Gemini</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-edit">Edit Details</button>
      </div>
    </div>
  `;

  // Checklist persistence + live progress update
  $('detail-body')
    .querySelectorAll('input[data-check-field]')
    .forEach((cb) => {
      cb.addEventListener('change', () => {
        toggleItemCheck(item.id, cb.dataset.checkField, parseInt(cb.dataset.checkIdx, 10));
        openDetailModal(item.id);
      });
    });

  // Step completion checkboxes
  $('detail-body')
    .querySelectorAll('input[data-step-done]')
    .forEach((cb) => {
      cb.addEventListener('change', () => {
        toggleStepDone(item.id, parseInt(cb.dataset.stepDone, 10));
        openDetailModal(item.id);
      });
    });

  // Step comments
  $('detail-body')
    .querySelectorAll('button[data-add-comment]')
    .forEach((btn) => {
      const idx = parseInt(btn.dataset.addComment, 10);
      const input = $('detail-body').querySelector(`input[data-step-input="${idx}"]`);
      const submitNote = () => {
        if (!input?.value.trim()) return;
        addStepComment(item.id, idx, input.value);
        openDetailModal(item.id);
        showToast('Step note saved!');
      };
      btn.addEventListener('click', submitNote);
      input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitNote();
        }
      });
    });

  $('detail-body')
    .querySelectorAll('button[data-del-comment]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const [sIdx, nIdx] = btn.dataset.delComment.split(':').map(Number);
        deleteStepComment(item.id, sIdx, nIdx);
        openDetailModal(item.id);
      });
    });

  // Step photos
  $('detail-body')
    .querySelectorAll('input[data-step-photo]')
    .forEach((input) => {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await compressImageFile(file);
          addStepPhoto(item.id, parseInt(input.dataset.stepPhoto, 10), dataUrl);
          openDetailModal(item.id);
          showToast('Step photo added!');
        } catch {
          showToast('Could not save photo — storage may be full.');
        }
      });
    });

  $('detail-body')
    .querySelectorAll('button[data-del-step-photo]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const [sIdx, pIdx] = btn.dataset.delStepPhoto.split(':').map(Number);
        deleteStepPhoto(item.id, sIdx, pIdx);
        openDetailModal(item.id);
      });
    });

  // Final result photos
  $('input-result-photo')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      addResultPhoto(item.id, dataUrl);
      openDetailModal(item.id);
      showToast('Result photo added!');
    } catch {
      showToast('Could not save photo — storage may be full.');
    }
  });

  $('detail-body')
    .querySelectorAll('button[data-del-result-photo]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteResultPhoto(item.id, parseInt(btn.dataset.delResultPhoto, 10));
        openDetailModal(item.id);
      });
    });

  // Tap any uploaded photo to view full-size
  $('detail-body')
    .querySelectorAll('img.zoomable-photo')
    .forEach((img) => {
      img.addEventListener('click', () => {
        const win = window.open();
        if (win) {
          win.document.write(`<img src="${img.src}" style="max-width:100%;height:auto;display:block;margin:auto;" />`);
        }
      });
    });

  $('btn-detail-gemini').addEventListener('click', async () => {
    const btn = $('btn-detail-gemini');
    if (!getGeminiKey()) {
      openGeminiModal(() => btn.click());
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Analyzing...';
    try {
      const ai = await analyzeItemWithGemini(item);
      const updated = { ...item };
      if (ai.description) {
        updated.notes = ai.description;
      }
      if (Array.isArray(ai.ingredients) && ai.ingredients.length) {
        updated.ingredients = ai.ingredients.map((text) => ({ text, checked: false }));
      }
      if (Array.isArray(ai.steps) && ai.steps.length) {
        updated.steps = ai.steps;
      }
      if (Array.isArray(ai.materials) && ai.materials.length) {
        updated.materials = ai.materials.map((text) => ({ text, checked: false }));
      }
      if (ai.prepTime && !updated.prepTime) updated.prepTime = ai.prepTime;
      if (ai.servings && !updated.servings) updated.servings = ai.servings;
      if (ai.estimatedPrice && !updated.price && !updated.projectCost) {
        if (cat.mode === 'place') updated.price = ai.estimatedPrice;
        else updated.projectCost = ai.estimatedPrice;
      }
      saveItem(updated);
      refreshAllViews();
      openDetailModal(item.id);
      showToast('Expanded details & steps with Gemini!');
    } catch (err) {
      showToast(err.message || 'Gemini analysis failed.');
      btn.disabled = false;
      btn.textContent = '✨ Expand Steps with Gemini';
    }
  });

  $('btn-detail-edit').addEventListener('click', () => {
    $('detail-modal-backdrop').classList.add('hidden');
    openItemModal(item);
  });

  $('btn-detail-delete').addEventListener('click', () => {
    deleteItem(item.id);
    $('detail-modal-backdrop').classList.add('hidden');
    refreshAllViews();
    showToast('Item deleted.');
  });

  $('detail-modal-backdrop').classList.remove('hidden');

  if (hasCoords) {
    renderDetailMiniMap('detail-minimap', item);
  }
}

function refreshAllViews() {
  renderCategoryControls();
  renderLibrary();
  if (currentView === 'map') renderMapView();
  if (currentView === 'recipes') renderRecipesView();
}

// Handle incoming Web Share Target (?url=...&text=...&title=...)
function checkIncomingShare() {
  const params = new URLSearchParams(window.location.search);
  const sharedUrl = params.get('url') || '';
  const sharedText = params.get('text') || '';
  const sharedTitle = params.get('title') || '';

  const extracted = extractUrlFromText(sharedUrl) || extractUrlFromText(sharedText);
  if (extracted || sharedTitle || sharedText) {
    // Clean URL without reloading
    window.history.replaceState({}, document.title, window.location.pathname);
    openItemModal({
      url: extracted,
      title: sharedTitle && !sharedTitle.startsWith('http') ? sharedTitle : '',
      notes: sharedText && sharedText !== extracted ? sharedText : ''
    });
    showToast('Received shared link!');
  }
}

// Event Wiring
function initEvents() {
  // Nav tabs (desktop + mobile)
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('brand-home')?.addEventListener('click', (e) => {
    e.preventDefault();
    switchView('library');
  });

  // Add buttons
  $('btn-open-add')?.addEventListener('click', () => openItemModal());
  $('btn-mobile-add').addEventListener('click', () => openItemModal());
  $('btn-empty-add').addEventListener('click', () => openItemModal());
  $('btn-add-recipe').addEventListener('click', () => openItemModal({ categoryId: 'cooking' }));

  // Escape key closes topmost open modal
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const modals = ['gemini-modal-backdrop', 'cat-modal-backdrop', 'detail-modal-backdrop', 'item-modal-backdrop'];
    for (const id of modals) {
      const el = $(id);
      if (el && !el.classList.contains('hidden')) {
        el.classList.add('hidden');
        break;
      }
    }
  });

  // Quick paste bar
  const handleQuickPaste = () => {
    const raw = $('quick-url-input').value.trim();
    const url = extractUrlFromText(raw);
    if (!url) {
      openItemModal();
      return;
    }
    $('quick-url-input').value = '';
    openItemModal({ url });
  };
  $('btn-quick-paste').addEventListener('click', handleQuickPaste);
  $('quick-url-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleQuickPaste();
    }
  });

  // Search & Platform filters
  $('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderLibrary();
  });
  $('platform-filter').addEventListener('change', (e) => {
    activePlatformFilter = e.target.value;
    renderLibrary();
  });
  $('map-category-filter').addEventListener('change', (e) => {
    mapCategoryFilter = e.target.value;
    renderMapView();
  });

  // Clear samples
  $('btn-clear-samples').addEventListener('click', () => {
    clearSampleItems();
    refreshAllViews();
    showToast('Starter examples cleared.');
  });

  // Item Modal controls
  $('btn-close-item-modal').addEventListener('click', closeItemModal);
  $('btn-cancel-item').addEventListener('click', closeItemModal);
  $('field-category').addEventListener('change', updateConditionalFieldsets);
  $('field-url').addEventListener('input', updateConditionalFieldsets);
  $('btn-fetch-meta').addEventListener('click', runAutoFill);
  $('btn-split-caption').addEventListener('click', () => {
    const raw = $('field-notes').value;
    const found = applySmartCaptionSplit(raw, { forceCategory: false });
    showToast(found ? 'Separated instructions & ingredients from caption!' : 'Caption cleaned as description.');
  });
  $('field-notes').addEventListener('paste', () => {
    setTimeout(() => {
      const raw = $('field-notes').value;
      if (raw.includes('\n')) {
        applySmartCaptionSplit(raw, { forceCategory: false });
      }
    }, 20);
  });

  $('btn-gemini-analyze').addEventListener('click', async () => {
    if (!getGeminiKey()) {
      openGeminiModal(() => $('btn-gemini-analyze').click());
      return;
    }
    const btn = $('btn-gemini-analyze');
    btn.disabled = true;
    btn.textContent = 'Analyzing...';
    try {
      const ai = await analyzeItemWithGemini({
        url: $('field-url').value.trim(),
        platform: detectPlatform($('field-url').value.trim()),
        categoryId: $('field-category').value,
        title: $('field-title').value.trim(),
        notes: $('field-notes').value.trim(),
        originalQuestion: $('field-original-question').value.trim(),
        topComment: $('field-top-comment').value.trim(),
        ingredients: $('field-ingredients').value.split('\n').filter(Boolean),
        steps: $('field-steps').value.split('\n').filter(Boolean),
        materials: $('field-materials').value.split('\n').filter(Boolean)
      });

      if (ai.categoryId && getCategories().some((c) => c.id === ai.categoryId)) {
        $('field-category').value = ai.categoryId;
        updateConditionalFieldsets();
      }
      if (ai.title && (!$('field-title').value.trim() || $('field-title').value === 'Instagram Reel')) {
        $('field-title').value = ai.title;
      }
      if (ai.description) {
        $('field-notes').value = ai.description;
      }
      if (ai.prepTime && !$('field-prep-time').value) $('field-prep-time').value = ai.prepTime;
      if (ai.servings && !$('field-servings').value) $('field-servings').value = ai.servings;
      if (Array.isArray(ai.ingredients) && ai.ingredients.length && !$('field-ingredients').value.trim()) {
        $('field-ingredients').value = ai.ingredients.join('\n');
      }
      if (Array.isArray(ai.steps) && ai.steps.length) {
        const cat = getCategoryById($('field-category').value);
        if (cat.mode === 'recipe' && !$('field-steps').value.trim()) {
          $('field-steps').value = ai.steps.join('\n');
        } else if (cat.mode !== 'recipe') {
          const formatted = ai.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
          $('field-notes').value = [$('field-notes').value.trim(), `Steps:\n${formatted}`].filter(Boolean).join('\n\n');
        }
      }
      if (Array.isArray(ai.materials) && ai.materials.length && !$('field-materials').value.trim()) {
        $('field-materials').value = ai.materials.join('\n');
      }
      if (ai.estimatedPrice) {
        if (!$('field-price').value) $('field-price').value = ai.estimatedPrice;
        if (!$('field-project-cost').value) $('field-project-cost').value = ai.estimatedPrice;
      }
      if (ai.locationHint && !$('field-location-name').value) {
        $('field-location-name').value = ai.locationHint;
      }
      showToast('Gemini filled in detailed steps & info!');
    } catch (err) {
      showToast(err.message || 'Gemini analysis failed.');
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ Analyze with Gemini';
    }
  });

  // Geocode search
  $('btn-geocode').addEventListener('click', async () => {
    const query = $('field-location-search').value.trim();
    if (!query) return;
    const resultsEl = $('geocode-results');
    resultsEl.classList.remove('hidden');
    resultsEl.innerHTML = '<div class="muted-text">Searching map...</div>';
    try {
      const places = await geocodeLocation(query);
      if (!places.length) {
        resultsEl.innerHTML = '<div class="muted-text">No matching locations found. Try a broader name or city.</div>';
        return;
      }
      resultsEl.innerHTML = places
        .map(
          (p, i) => `
        <button type="button" class="geocode-option" data-geo-idx="${i}">
          📍 ${escapeHtml(p.displayName)}
        </button>
      `
        )
        .join('');
      resultsEl.querySelectorAll('.geocode-option').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chosen = places[parseInt(btn.dataset.geoIdx, 10)];
          $('field-location-name').value = chosen.shortName;
          $('field-lat').value = chosen.lat.toFixed(6);
          $('field-lng').value = chosen.lng.toFixed(6);
          resultsEl.classList.add('hidden');
        });
      });
    } catch {
      resultsEl.innerHTML = '<div class="muted-text">Location search unavailable offline. Enter coordinates manually.</div>';
    }
  });

  // Save Item Form
  $('item-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = extractUrlFromText($('field-url').value.trim()) || $('field-url').value.trim();
    const categoryId = $('field-category').value;
    const cat = getCategoryById(categoryId);

    const thumbnail = $('field-thumbnail').value.trim() || getScreenshotUrl(url);

    const payload = {
      id: $('field-id').value || undefined,
      isSample: false,
      url,
      platform: detectPlatform(url),
      title: $('field-title').value.trim(),
      categoryId,
      notes: $('field-notes').value.trim(),
      thumbnail,
      author: $('field-author').value.trim(),
      originalQuestion: $('field-original-question').value.trim(),
      topComment: $('field-top-comment').value.trim(),
      topCommentAuthor: $('field-top-comment-author').value.trim()
    };

    if (cat.mode === 'place') {
      const lat = parseFloat($('field-lat').value);
      const lng = parseFloat($('field-lng').value);
      payload.locationName = $('field-location-name').value.trim();
      payload.price = $('field-price').value.trim();
      payload.lat = Number.isNaN(lat) ? undefined : lat;
      payload.lng = Number.isNaN(lng) ? undefined : lng;
      payload.visited = $('field-visited').checked;
    } else if (cat.mode === 'recipe') {
      payload.prepTime = $('field-prep-time').value.trim();
      payload.servings = $('field-servings').value.trim();
      payload.ingredients = $('field-ingredients')
        .value.split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text) => ({ text, checked: false }));
      payload.steps = $('field-steps')
        .value.split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (cat.mode === 'project') {
      payload.projectStatus = $('field-project-status').value;
      payload.projectCost = $('field-project-cost').value.trim();
      payload.materials = $('field-materials')
        .value.split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text) => ({ text, checked: false }));
      const stepsFromNotes = $('field-steps').value
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      if (stepsFromNotes.length) payload.steps = stepsFromNotes;
    }

    saveItem(payload);
    closeItemModal();
    refreshAllViews();
    showToast(`Saved to ${cat.name}!`);
  });

  // Detail Modal close
  $('btn-close-detail').addEventListener('click', () => $('detail-modal-backdrop').classList.add('hidden'));
  $('detail-modal-backdrop').addEventListener('click', (e) => {
    if (e.target === $('detail-modal-backdrop')) $('detail-modal-backdrop').classList.add('hidden');
  });

  // Custom Category Modal
  $('btn-manage-categories').addEventListener('click', () => {
    $('cat-form').reset();
    $('cat-modal-backdrop').classList.remove('hidden');
  });
  $('btn-close-cat').addEventListener('click', () => $('cat-modal-backdrop').classList.add('hidden'));
  $('btn-cancel-cat').addEventListener('click', () => $('cat-modal-backdrop').classList.add('hidden'));
  $('cat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('cat-name').value.trim();
    const mode = $('cat-mode').value;
    if (!name) return;
    addCustomCategory(name, mode);
    $('cat-modal-backdrop').classList.add('hidden');
    refreshAllViews();
    showToast(`Added "${name}" category!`);
  });

  // Gemini API Key Settings (in-app modal + topbar + Share tab sync)
  const updateGeminiStatus = () => {
    const key = getGeminiKey();
    $('gemini-api-key-input').value = key;
    $('modal-gemini-key').value = key;
    $('gemini-key-status').textContent = key ? '✓ Connected (stored locally on this device)' : 'Not connected';
    $('modal-gemini-status').textContent = key ? '✓ Connected (stored locally on this device)' : 'Not connected';
    if ($('btn-gemini-settings')) {
      $('btn-gemini-settings').textContent = key ? '✨ AI Ready' : '✨ Gemini';
    }
    $('btn-clear-gemini-key').classList.toggle('hidden', !key);
  };
  updateGeminiStatus();

  window.openGeminiModal = (onSaved = null) => {
    pendingGeminiCallback = typeof onSaved === 'function' ? onSaved : null;
    updateGeminiStatus();
    $('gemini-modal-backdrop').classList.remove('hidden');
    $('modal-gemini-key').focus();
  };

  const closeGeminiModal = () => {
    $('gemini-modal-backdrop').classList.add('hidden');
    pendingGeminiCallback = null;
  };

  $('btn-gemini-settings')?.addEventListener('click', () => window.openGeminiModal());
  $('btn-close-gemini-modal').addEventListener('click', closeGeminiModal);
  $('btn-cancel-gemini-modal').addEventListener('click', closeGeminiModal);
  $('gemini-modal-backdrop').addEventListener('click', (e) => {
    if (e.target === $('gemini-modal-backdrop')) closeGeminiModal();
  });

  $('gemini-modal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $('modal-gemini-key').value.trim();
    setGeminiKey(val);
    updateGeminiStatus();
    const cb = pendingGeminiCallback;
    $('gemini-modal-backdrop').classList.add('hidden');
    pendingGeminiCallback = null;
    showToast(val ? 'Gemini API key saved!' : 'Gemini API key cleared.');
    if (val && cb) cb();
  });

  $('btn-clear-gemini-key').addEventListener('click', () => {
    setGeminiKey('');
    updateGeminiStatus();
    closeGeminiModal();
    showToast('Gemini API key cleared.');
  });

  $('btn-save-gemini-key').addEventListener('click', () => {
    const val = $('gemini-api-key-input').value.trim();
    setGeminiKey(val);
    updateGeminiStatus();
    showToast(val ? 'Gemini API key saved!' : 'Gemini API key cleared.');
  });

  const runGeminiTest = async (btn, inputEl, statusEl) => {
    const key = inputEl.value.trim();
    const prevText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Testing...';
    statusEl.textContent = 'Testing connection to Gemini...';
    try {
      await testGeminiConnection(key);
      statusEl.textContent = '✓ Connection works! Gemini 3.5 Flash-Lite responded.';
      showToast('Gemini connection works!');
    } catch (err) {
      statusEl.textContent = `✕ ${err.message}`;
      showToast(err.message || 'Gemini test failed.');
    } finally {
      btn.disabled = false;
      btn.textContent = prevText;
    }
  };

  $('btn-test-gemini').addEventListener('click', () =>
    runGeminiTest($('btn-test-gemini'), $('modal-gemini-key'), $('modal-gemini-status'))
  );
  $('btn-test-gemini-card').addEventListener('click', () =>
    runGeminiTest($('btn-test-gemini-card'), $('gemini-api-key-input'), $('gemini-key-status'))
  );

  // Automatic Cross-Device Sync (Secret GitHub Gist)
  let syncTimer = null;
  let lastFocusSync = 0;

  const updateSyncStatus = (msgOverride = '') => {
    const token = getSyncToken();
    $('sync-token-input').value = token;
    $('btn-sync-now').classList.toggle('hidden', !token);
    $('btn-disconnect-sync').classList.toggle('hidden', !token);
    if (msgOverride) {
      $('sync-status-text').textContent = msgOverride;
      return;
    }
    if (!token) {
      $('sync-status-text').textContent = 'Not connected — local device only';
    } else {
      const last = getLastSyncAt();
      $('sync-status-text').textContent = last
        ? `✓ Connected · Last synced ${formatShortTime(last)}`
        : '✓ Connected';
    }
  };
  updateSyncStatus();

  const runSyncPull = async ({ silent = true } = {}) => {
    if (!isSyncConfigured()) return;
    try {
      updateSyncStatus('Syncing...');
      await pullAndMergeSync(getSyncSnapshot, applySyncSnapshot);
      refreshAllViews();
      updateSyncStatus();
      if (!silent) showToast('Synced with your Secret Gist!');
    } catch (err) {
      updateSyncStatus(`✕ Sync error: ${err.message}`);
      if (!silent) showToast(err.message || 'Sync failed.');
    }
  };

  window.addEventListener('keepinminds:changed', () => {
    if (!isSyncConfigured()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
      try {
        updateSyncStatus('Syncing changes...');
        await pushSyncState(getSyncSnapshot());
        updateSyncStatus();
      } catch (err) {
        updateSyncStatus(`✕ Sync error: ${err.message}`);
      }
    }, 1200);
  });

  window.addEventListener('focus', () => {
    if (!isSyncConfigured()) return;
    if (Date.now() - lastFocusSync > 30000) {
      lastFocusSync = Date.now();
      runSyncPull({ silent: true });
    }
  });

  $('btn-connect-sync').addEventListener('click', async () => {
    const val = $('sync-token-input').value.trim();
    if (!val) {
      showToast('Paste a GitHub token with gist scope first.');
      return;
    }
    setSyncToken(val);
    await runSyncPull({ silent: false });
  });

  $('btn-sync-now').addEventListener('click', () => runSyncPull({ silent: false }));

  $('btn-disconnect-sync').addEventListener('click', () => {
    setSyncToken('');
    setSyncGistId('');
    updateSyncStatus();
    showToast('Disconnected automatic sync.');
  });

  // Share & Backup controls
  $('btn-copy-shortcut-base').addEventListener('click', async () => {
    const baseUrl = window.location.origin + window.location.pathname + '?url=';
    await navigator.clipboard.writeText(baseUrl);
    showToast('Copied Share Base URL!');
  });

  $('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([exportLibraryJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `keepinminds-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('Backup downloaded!');
  });

  $('import-json-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importLibraryJSON(text);
      refreshAllViews();
      showToast('Backup imported!');
    } catch {
      showToast('Could not import file — invalid JSON.');
    }
    e.target.value = '';
  });

  window._runInitialSync = () => runSyncPull({ silent: true });
}

// Boot
document.addEventListener('DOMContentLoaded', () => {
  initPWA();
  initEvents();
  refreshAllViews();
  checkIncomingShare();
  window._runInitialSync?.();
});
