// Gemini API integration (client-side using user's own Google AI Studio API key)

const GEMINI_KEY_STORAGE = 'keepinminds_gemini_key_v1';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function getGeminiKey() {
  return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
}

export function setGeminiKey(key) {
  const trimmed = (key || '').trim();
  if (trimmed) {
    localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}

export async function testGeminiConnection(overrideKey) {
  const apiKey = (overrideKey || getGeminiKey() || '').trim();
  if (!apiKey) {
    throw new Error('Enter a Gemini API key first.');
  }
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: 'OK' }] }],
      generationConfig: {
        maxOutputTokens: 4,
        temperature: 0
      }
    })
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Gemini API error (${res.status})`);
  }
  return true;
}

export async function analyzeItemWithGemini(item) {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    throw new Error('NO_KEY');
  }

  const clip = (str, max = 500) => (str || '').trim().slice(0, max);

  const existingMaterials = (item.materials || [])
    .map((m) => (typeof m === 'string' ? m : m.text))
    .filter(Boolean)
    .join(', ');
  const existingSteps = (item.steps || []).filter(Boolean).join(' | ');

  const lines = [
    `URL: ${item.url || ''}`,
    `Platform: ${item.platform || ''}`,
    `Category: ${item.categoryId || 'other'}`,
    item.title ? `Title: ${clip(item.title, 160)}` : '',
    item.notes ? `Notes: ${clip(item.notes, 600)}` : '',
    item.originalQuestion ? `Question: ${clip(item.originalQuestion, 240)}` : '',
    item.topComment ? `TopComment: ${clip(item.topComment, 500)}` : '',
    existingMaterials ? `CurrentMaterials: ${clip(existingMaterials, 250)}` : '',
    existingSteps ? `CurrentSteps: ${clip(existingSteps, 300)}` : ''
  ].filter(Boolean);

  const prompt = `You are a practical project/recipe/tech guide assistant. Analyze this saved item and provide thorough, actionable instructions and specific materials/measurements so the user can actually build, cook, or set it up.
- Never give vague items like "wood" or "tools" — include realistic dimensions, thicknesses, quantities, hardware, or exact tech specs/packages (e.g. "3/4-inch pine boards (cut list: 2x 16x10in, 2x 10x10in...)" or "Raspberry Pi + microSD + Ethernet cable").
- Write clear, detailed step-by-step instructions with actual measurements, joinery/assembly details, cooking temps/times, or exact commands/network settings (like Pi-hole install & router DNS setup).
- Write a helpful description explaining how the project works and key tips.

${lines.join('\n')}

Return ONLY JSON:
{"title":"","categoryId":"cooking|activities|travel|tech|woodworking|art|diy|fitness|reading|other","description":"detailed 2-4 sentence overview + key tips","prepTime":"","servings":"","ingredients":[""],"steps":["Detailed step 1...","Detailed step 2..."],"materials":["Specific material with size/qty..."],"estimatedPrice":"","locationHint":""}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 1400,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Gemini API error (${res.status})`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Empty response from Gemini');
  }

  return JSON.parse(text);
}
