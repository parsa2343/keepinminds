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
  if (lower.includes('reddit.com') || lower.includes('redd.it')) return 'reddit';
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  return 'other';
}

export function inferCategoryFromText(text) {
  const lower = (text || '').toLowerCase();

  if (/\b(recipe|cook|bake|ingredients|tbsp|tsp|cups?|oven|skillet|noodles|pasta|salad|sauce|dinner|breakfast|lunch|marinate)\b/.test(lower)) {
    return 'cooking';
  }
  if (/\b(tech|gadget|keyboard|laptop|macbook|pc|monitor|gpu|cpu|software|app|coding|homelab|raspberry pi|3d print|desk setup|headphones|camera|linux|ai tool)\b/.test(lower)) {
    return 'tech';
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
  if (/\b(workout|gym|exercise|mobility|stretch|running|cardio|protein|fitness|kettlebell)\b/.test(lower)) {
    return 'fitness';
  }
  if (/\b(book|podcast|course|study|history|science|read|essay|article)\b/.test(lower)) {
    return 'reading';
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

function extractYouTubeId(url) {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i);
  return match ? match[1] : null;
}

function extractRedditImage(post) {
  if (!post) return '';
  if (post.preview?.images?.[0]?.source?.url) {
    return post.preview.images[0].source.url;
  }
  if (post.media_metadata) {
    const firstKey = Object.keys(post.media_metadata)[0];
    const meta = post.media_metadata[firstKey];
    if (meta?.s?.u) return meta.s.u;
    if (meta?.s?.gif) return meta.s.gif;
  }
  if (post.secure_media?.oembed?.thumbnail_url) {
    return post.secure_media.oembed.thumbnail_url;
  }
  if (post.url_overridden_by_dest && /\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(post.url_overridden_by_dest)) {
    return post.url_overridden_by_dest;
  }
  if (post.thumbnail && /^https?:\/\//i.test(post.thumbnail)) {
    return post.thumbnail;
  }
  return '';
}

export async function fetchLinkMetadata(url) {
  const platform = detectPlatform(url);
  const result = {
    platform,
    title: '',
    author: '',
    thumbnail: '',
    notes: '',
    originalQuestion: '',
    topComment: '',
    topCommentAuthor: ''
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
      // Fallback below
    }
    if (!result.author) {
      const userMatch = url.match(/tiktok\.com\/(@[A-Za-z0-9_.-]+)/i);
      if (userMatch) result.author = userMatch[1];
    }
  } else if (platform === 'youtube') {
    const ytId = extractYouTubeId(url);
    if (ytId) {
      result.thumbnail = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    }
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
      if (res.ok) {
        const data = await res.json();
        result.title = data.title || '';
        result.author = data.author_name || '';
        if (data.thumbnail_url) result.thumbnail = data.thumbnail_url;
      }
    } catch {
      // Still have ytimg thumbnail
    }
  } else if (platform === 'reddit') {
    try {
      const cleanBase = url.split('?')[0].split('#')[0].replace(/\/$/, '');
      if (cleanBase.includes('/comments/')) {
        const jsonUrl = `${cleanBase}.json?limit=6&sort=top&raw_json=1`;
        const res = await fetch(jsonUrl);
        if (res.ok) {
          const data = await res.json();
          const post = data?.[0]?.data?.children?.[0]?.data;
          if (post) {
            result.originalQuestion = post.title || '';
            result.title = post.title || '';
            result.author = post.subreddit_name_prefixed
              ? `${post.subreddit_name_prefixed}${post.author ? ` · u/${post.author}` : ''}`
              : post.author
                ? `u/${post.author}`
                : '';
            result.notes = (post.selftext || '').trim();
            result.thumbnail = extractRedditImage(post);
          }
          const comments = data?.[1]?.data?.children || [];
          const validComments = comments.filter(
            (c) => c.kind === 't1' && c.data && !c.data.stickied && c.data.body && c.data.body !== '[deleted]' && c.data.body !== '[removed]'
          );
          const best =
            validComments.find((c) => c.data.author !== 'AutoModerator') || validComments[0];
          if (best?.data) {
            result.topComment = best.data.body.trim();
            result.topCommentAuthor = best.data.author ? `u/${best.data.author}` : '';
          }
        }
      }
    } catch {
      // Fallback below
    }
  } else if (platform === 'instagram') {
    const igMatch = url.match(/instagram\.com\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)/i);
    if (igMatch) {
      result.title = result.title || 'Instagram Reel';
    }
  }

  // Screenshot fallback: try Microlink screenshot=true (with short timeout), then mShots direct screenshot URL
  if (!result.thumbnail && url && /^https?:\/\//i.test(url)) {
    try {
      const mlRes = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true`, {
        signal: AbortSignal.timeout ? AbortSignal.timeout(3500) : undefined
      });
      if (mlRes.ok) {
        const ml = await mlRes.json();
        const d = ml?.data;
        if (d) {
          if (d.screenshot?.url) result.thumbnail = d.screenshot.url;
          else if (d.image?.url) result.thumbnail = d.image.url;
          if (!result.title && d.title) result.title = d.title;
          if (!result.notes && d.description) result.notes = d.description;
          if (!result.author && d.author) result.author = d.author;
        }
      }
    } catch {
      // Ignore if offline or blocked
    }
  }

  if (!result.thumbnail && url && /^https?:\/\//i.test(url)) {
    result.thumbnail = getScreenshotUrl(url);
  }

  return result;
}

export function getScreenshotUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return '';
  return `https://s0.wp.com/mshots/v1/${encodeURIComponent(url)}?w=800`;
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
