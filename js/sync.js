// Automatic Cross-Device Sync via Private (Secret) GitHub Gist
// Token is stored only in this browser's localStorage and never committed to the repo.

const SYNC_TOKEN_KEY = 'keepinminds_gist_token_v1';
const SYNC_GIST_ID_KEY = 'keepinminds_gist_id_v1';
const SYNC_LAST_AT_KEY = 'keepinminds_last_sync_v1';
const GIST_FILENAME = 'keepinminds-sync.json';

export function getSyncToken() {
  return localStorage.getItem(SYNC_TOKEN_KEY) || '';
}

export function setSyncToken(token) {
  const trimmed = (token || '').trim();
  if (trimmed) localStorage.setItem(SYNC_TOKEN_KEY, trimmed);
  else localStorage.removeItem(SYNC_TOKEN_KEY);
}

export function getSyncGistId() {
  return localStorage.getItem(SYNC_GIST_ID_KEY) || '';
}

export function setSyncGistId(id) {
  const trimmed = (id || '').trim();
  if (trimmed) localStorage.setItem(SYNC_GIST_ID_KEY, trimmed);
  else localStorage.removeItem(SYNC_GIST_ID_KEY);
}

export function getLastSyncAt() {
  const raw = localStorage.getItem(SYNC_LAST_AT_KEY);
  return raw ? parseInt(raw, 10) : 0;
}

function setLastSyncAt(ts) {
  localStorage.setItem(SYNC_LAST_AT_KEY, String(ts));
}

export function isSyncConfigured() {
  return Boolean(getSyncToken());
}

async function gistRequest(path, token, options = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `GitHub API error (${res.status})`);
  }
  return res.json();
}

export async function findOrCreateSyncGist(token, initialPayload) {
  let gistId = getSyncGistId();

  // Verify existing gistId if stored
  if (gistId) {
    try {
      const existing = await gistRequest(`/gists/${gistId}`, token);
      if (existing?.id) return existing;
    } catch {
      gistId = '';
    }
  }

  // Search user's gists for existing keepinminds-sync.json
  const gists = await gistRequest('/gists?per_page=50', token);
  const found = Array.isArray(gists)
    ? gists.find((g) => g.files && g.files[GIST_FILENAME])
    : null;

  if (found) {
    setSyncGistId(found.id);
    return gistRequest(`/gists/${found.id}`, token);
  }

  // Create a new Secret Gist (public: false)
  const created = await gistRequest('/gists', token, {
    method: 'POST',
    body: JSON.stringify({
      description: 'KeepInMinds Private Library Sync',
      public: false,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(initialPayload, null, 2)
        }
      }
    })
  });
  setSyncGistId(created.id);
  return created;
}

export function mergeSyncData(localState, remoteState) {
  const localDeleted = localState.deletedIds || {};
  const remoteDeleted = remoteState.deletedIds || {};
  const mergedDeleted = { ...localDeleted };

  for (const [id, ts] of Object.entries(remoteDeleted)) {
    if (!mergedDeleted[id] || ts > mergedDeleted[id]) {
      mergedDeleted[id] = ts;
    }
  }

  // Merge categories by id
  const catMap = new Map();
  for (const c of localState.categories || []) catMap.set(c.id, c);
  for (const c of remoteState.categories || []) {
    if (!catMap.has(c.id)) catMap.set(c.id, c);
  }

  // Merge items by id using newest updatedAt/createdAt
  const itemMap = new Map();
  const allItems = [...(localState.items || []), ...(remoteState.items || [])];
  for (const item of allItems) {
    if (!item || !item.id) continue;
    const itemTs = item.updatedAt || item.createdAt || 0;
    const delTs = mergedDeleted[item.id] || 0;
    if (delTs >= itemTs && delTs > 0) continue;

    const existing = itemMap.get(item.id);
    if (!existing) {
      itemMap.set(item.id, item);
    } else {
      const existingTs = existing.updatedAt || existing.createdAt || 0;
      if (itemTs > existingTs) itemMap.set(item.id, item);
    }
  }

  let mergedItems = Array.from(itemMap.values());
  const hasReal = mergedItems.some((i) => !i.isSample);
  if (hasReal) {
    mergedItems = mergedItems.filter((i) => !i.isSample);
  }
  mergedItems.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return {
    categories: Array.from(catMap.values()),
    items: mergedItems,
    deletedIds: mergedDeleted
  };
}

export async function pullAndMergeSync(getLocalStateFn, applyMergedStateFn) {
  const token = getSyncToken();
  if (!token) throw new Error('NO_SYNC_TOKEN');

  const localState = getLocalStateFn();
  const gist = await findOrCreateSyncGist(token, {
    ...localState,
    syncedAt: Date.now()
  });

  const file = gist.files?.[GIST_FILENAME];
  let remoteState = { categories: [], items: [], deletedIds: {} };
  if (file?.content) {
    try {
      remoteState = JSON.parse(file.content);
    } catch {
      remoteState = { categories: [], items: [], deletedIds: {} };
    }
  }

  const merged = mergeSyncData(localState, remoteState);
  applyMergedStateFn(merged);

  // If local had items/changes not yet in remote, push merged back
  const localHash = JSON.stringify({ items: localState.items, categories: localState.categories, deletedIds: localState.deletedIds });
  const remoteHash = JSON.stringify({ items: remoteState.items || [], categories: remoteState.categories || [], deletedIds: remoteState.deletedIds || {} });
  if (localHash !== remoteHash) {
    await pushSyncState(merged);
  } else {
    setLastSyncAt(Date.now());
  }

  return merged;
}

export async function pushSyncState(state) {
  const token = getSyncToken();
  if (!token) return;

  const gistId = getSyncGistId();
  if (!gistId) {
    await findOrCreateSyncGist(token, { ...state, syncedAt: Date.now() });
    setLastSyncAt(Date.now());
    return;
  }

  await gistRequest(`/gists/${gistId}`, token, {
    method: 'PATCH',
    body: JSON.stringify({
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify({ ...state, syncedAt: Date.now() }, null, 2)
        }
      }
    })
  });
  setLastSyncAt(Date.now());
}
