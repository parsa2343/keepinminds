// Interactive Leaflet Map Controller

let mainMap = null;
let markersLayer = null;
let markerById = new Map();
let miniMap = null;

function createPinIcon(price, visited) {
  const label = price ? price : 'Pin';
  const bg = visited ? '#3D6B52' : '#C2593F';
  return L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="
      display:inline-flex;
      align-items:center;
      gap:4px;
      background:${bg};
      color:#fff;
      font-family:'JetBrains Mono',monospace;
      font-size:11px;
      font-weight:600;
      padding:4px 9px;
      border-radius:999px;
      border:2px solid #fff;
      box-shadow:0 3px 10px rgba(28,25,23,0.25);
      white-space:nowrap;
      transform:translate(-50%,-50%);
    ">${escapeHtml(label)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0]
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function initOrRefreshMap(containerId, placeItems, getCategoryFn, onOpenDetail) {
  if (typeof L === 'undefined') return;

  const container = document.getElementById(containerId);
  if (!container) return;

  if (!mainMap) {
    mainMap = L.map(containerId, {
      zoomControl: true,
      scrollWheelZoom: true
    }).setView([45.5017, -73.5673], 12);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(mainMap);

    markersLayer = L.layerGroup().addTo(mainMap);
  }

  markersLayer.clearLayers();
  markerById.clear();

  const valid = placeItems.filter(
    (item) => typeof item.lat === 'number' && !Number.isNaN(item.lat) && typeof item.lng === 'number' && !Number.isNaN(item.lng)
  );

  const bounds = [];
  valid.forEach((item) => {
    const cat = getCategoryFn(item.categoryId);
    const marker = L.marker([item.lat, item.lng], {
      icon: createPinIcon(item.price, item.visited)
    });

    const popupEl = document.createElement('div');
    popupEl.style.minWidth = '200px';
    popupEl.style.fontFamily = "'Plus Jakarta Sans', sans-serif";
    popupEl.innerHTML = `
      <div style="font-size:11px;font-weight:700;color:#2B5B84;text-transform:uppercase;margin-bottom:3px;">
        ${escapeHtml(cat.name)}${item.visited ? ' · Visited' : ''}
      </div>
      <div style="font-weight:700;font-size:14px;margin-bottom:4px;color:#1C1917;">${escapeHtml(item.title)}</div>
      ${item.locationName ? `<div style="font-size:12px;color:#6B6560;margin-bottom:4px;">📍 ${escapeHtml(item.locationName)}</div>` : ''}
      ${item.price ? `<div style="font-size:12px;font-family:'JetBrains Mono',monospace;color:#1C1917;margin-bottom:8px;">Price: <strong>${escapeHtml(item.price)}</strong></div>` : ''}
      <div style="display:flex;gap:8px;align-items:center;">
        <button type="button" class="popup-detail-btn" style="
          background:#C2593F;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer;
        ">View Details</button>
        <a href="https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}" target="_blank" rel="noopener" style="font-size:12px;color:#2B5B84;font-weight:600;text-decoration:none;">Directions ↗</a>
      </div>
    `;

    popupEl.querySelector('.popup-detail-btn').addEventListener('click', () => {
      onOpenDetail(item.id);
    });

    marker.bindPopup(popupEl);
    marker.addTo(markersLayer);
    markerById.set(item.id, marker);
    bounds.push([item.lat, item.lng]);
  });

  setTimeout(() => {
    mainMap.invalidateSize();
    if (bounds.length === 1) {
      mainMap.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      mainMap.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
    } else {
      mainMap.setView([45.5017, -73.5673], 12);
    }
  }, 60);
}

export function focusMapItem(itemId) {
  const marker = markerById.get(itemId);
  if (marker && mainMap) {
    mainMap.setView(marker.getLatLng(), 15, { animate: true });
    marker.openPopup();
  }
}

export function renderDetailMiniMap(containerId, item) {
  if (typeof L === 'undefined') return;
  if (miniMap) {
    miniMap.remove();
    miniMap = null;
  }
  const el = document.getElementById(containerId);
  if (!el || typeof item.lat !== 'number' || typeof item.lng !== 'number') return;

  miniMap = L.map(containerId, {
    zoomControl: false,
    attributionControl: false
  }).setView([item.lat, item.lng], 14);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19
  }).addTo(miniMap);

  L.marker([item.lat, item.lng], {
    icon: createPinIcon(item.price, item.visited)
  }).addTo(miniMap);

  setTimeout(() => miniMap && miniMap.invalidateSize(), 80);
}
