// Smart URL, oEmbed, Caption Parser & Geocoder

export function extractUrlFromText(input) {
  if (!input) return '';
  const match = input.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0].replace(/[),.;!?]+$/, '') : '';
}

export function detectPlatform(url) {
  if (!url) return 'other';
  const lower = url.toLowerCase();
  if (lower.includes('tiktok.com')) return 'tiktok';
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'instagram';
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  return 'other';
}

export function inferCategoryFromText(text) {
  const lower = (text || '').toLowerCase();

  if (/\b(recipe|cook|bake|ingredients|tbsp|tsp|cups?|oven|skillet|noodles|pasta|salad|sauce|dinner|breakfast|lunch|marinate)\b/.test(lower)) {
    return 'cooking';
  }
  if (/\b(woodwork|woodworking|lumber|oak|walnut|plywood|saw|chisel|router|joinery|mortise|tenon|sandpaper|workbench|table)\b/.test(lower)) {
    return 'woodworking';
  }
  if (/\b(paint|painting|canvas|acrylic|oil paint|clay|pottery|ceramics|sketch|drawing|watercolor|art project|sculpture|plaster)\b/.test(lower)) {
    return 'art';
  }
  if (/\b(hike|trail|museum|gallery|market|cafe|coffee|restaurant|bar|tickets|admission|visit|park|beach|patio|bistro|brunch)\b/.test(lower)) {
    return 'activities';
  }
  if (/\b(diy|renovation|shelf|organize|craft|home project)\b/.test(lower)) {
    return 'diy';
  }
  return null;
}

export function extractPriceFromText(text) {
  if (!text) return '';
  const rangeMatch = text.match(/\$\s?\d+(?:\.\d{2})?\s?[-–to]+\s?\$?\d+(?:\.\d{2})?/i);
  if (rangeMatch) return rangeMatch[0].replace(/\s+/g, '');
  const singleMatch = text.match(/\$\s?\d+(?:\.\d{2})?/);
  if (singleMatch) return singleMatch[0].replace(/\s+/g, '');
  if (/\bfree\b/i.test(text)) return 'Free';
  return '';
}

export async function fetchLinkMetadata(url) {
  const platform = detectPlatform(url);
  const result = {
    platform,
    title: '',
    author: '',
    thumbnail: '',
    notes: ''
  };

  if (platform === 'tiktok') {
    try {
      const endpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;
      const res = await fetch(endpoint);
      if (res.ok) {
        const data = await res.json();
        result.title = data.title ? data.title.slice(0, 120) : '';
        result.author = data.author_unique_id ? `@${data.author_unique_id}` : data.author_name || '';
        result.thumbnail = data.thumbnail_url || '';
        result.notes = data.title || '';
      }
    } catch {
      // Fallback to URL parsing if offline or CORS blocked
    }
    if (!result.author) {
      const userMatch = url.match(/tiktok\.com\/(@[A-Za-z0-9_.-]+)/i);
      if (userMatch) result.author = userMatch[1];
    }
  } else if (platform === 'instagram') {
    const igMatch = url.match(/instagram\.com\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)/i);
    if (igMatch) {
      result.title = result.title || 'Instagram Reel';
    }
  }

  return result;
}

export async function geocodeLocation(query) {
  if (!query || !query.trim()) return [];
  const endpoint = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query.trim())}`;
  const res = await fetch(endpoint, {
    headers: {
      Accept: 'application/json'
    }
  });
  if (!res.ok) throw new Error('Geocoding failed');
  const data = await res.json();
  return data.map((place) => ({
    displayName: place.display_name,
    shortName: place.name || place.display_name.split(',')[0],
    lat: parseFloat(place.lat),
    lng: parseFloat(place.lon)
  }));
}
