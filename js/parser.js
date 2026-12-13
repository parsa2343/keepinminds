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

export function parseCaptionDetails(rawCaption) {
  if (!rawCaption) {
    return { description: '', ingredients: [], steps: [], materials: [], suggestedTitle: '' };
  }

  // Strip URLs from caption text
  const cleaned = rawCaption.replace(/https?:\/\/[^\s<>"']+/gi, '').trim();
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const descriptionLines = [];
  const ingredients = [];
  const steps = [];
  const materials = [];

  let currentSection = 'description'; // 'description' | 'ingredients' | 'steps' | 'materials'

  const ingredientHeaderRe = /^(ingredients|for the [a-z\s]+|you['’]?ll need|what you need|shopping list)\s*:?\s*$/i;
  const stepsHeaderRe = /^(instructions|directions|steps|method|how to make it|how to|preparation|procedure)\s*:?\s*$/i;
  const materialsHeaderRe = /^(materials|tools|tools\s*&\s*materials|supplies|equipment)\s*:?\s*$/i;

  const numberedStepRe = /^(?:step\s*\d+[:.)]?|\d+[.)])\s+(.+)$/i;
  const bulletLineRe = /^(?:[-•*▪▫]\s+)(.+)$/;
  const measurementRe = /^(\d+(?:[./]\d+)?\s*(?:tbsp|tsp|cups?|oz|lb|lbs|g|kg|ml|l|cloves?|pinch|dash|slices?|pieces?|cans?)\b.+)$/i;

  for (const line of lines) {
    // Check inline "Ingredients: ..." or "Instructions: ..."
    const inlineIng = line.match(/^(?:ingredients|what you need)\s*:\s*(.+)$/i);
    if (inlineIng) {
      currentSection = 'ingredients';
      inlineIng[1].split(/[,;]+/).map((s) => s.trim()).filter(Boolean).forEach((x) => ingredients.push(x));
      continue;
    }

    const inlineSteps = line.match(/^(?:instructions|directions|steps|method)\s*:\s*(.+)$/i);
    if (inlineSteps) {
      currentSection = 'steps';
      steps.push(inlineSteps[1].trim());
      continue;
    }

    const inlineMat = line.match(/^(?:materials|tools|supplies)\s*:\s*(.+)$/i);
    if (inlineMat) {
      currentSection = 'materials';
      inlineMat[1].split(/[,;]+/).map((s) => s.trim()).filter(Boolean).forEach((x) => materials.push(x));
      continue;
    }

    if (ingredientHeaderRe.test(line)) {
      currentSection = 'ingredients';
      continue;
    }
    if (stepsHeaderRe.test(line)) {
      currentSection = 'steps';
      continue;
    }
    if (materialsHeaderRe.test(line)) {
      currentSection = 'materials';
      continue;
    }

    // Numbered steps always go to steps
    const stepMatch = line.match(numberedStepRe);
    if (stepMatch) {
      currentSection = 'steps';
      steps.push(stepMatch[1].trim());
      continue;
    }

    const bulletMatch = line.match(bulletLineRe);
    const cleanLine = bulletMatch ? bulletMatch[1].trim() : line;

    if (currentSection === 'ingredients') {
      ingredients.push(cleanLine);
    } else if (currentSection === 'steps') {
      steps.push(cleanLine);
    } else if (currentSection === 'materials') {
      materials.push(cleanLine);
    } else if (measurementRe.test(cleanLine)) {
      ingredients.push(cleanLine);
    } else {
      descriptionLines.push(line);
    }
  }

  // Fallback: if everything went into steps/ingredients, keep first line as title/summary
  const description = descriptionLines.join('\n').trim();
  const firstMeaningful = (descriptionLines[0] || lines[0] || '').replace(/#\S+/g, '').trim();
  const suggestedTitle = firstMeaningful.length > 90 ? firstMeaningful.slice(0, 87) + '...' : firstMeaningful;

  return {
    description,
    ingredients,
    steps,
    materials,
    suggestedTitle
  };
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
