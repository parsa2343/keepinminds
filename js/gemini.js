// Gemini API integration (client-side using user's own Google AI Studio API key)

const GEMINI_KEY_STORAGE = 'keepinminds_gemini_key_v1';
const GEMINI_MODEL = 'gemini-2.5-flash';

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
      contents: [{ parts: [{ text: 'Reply with only the word: OK' }] }],
      generationConfig: { maxOutputTokens: 8, temperature: 0 }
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

  const prompt = `You are helping organize a saved social media link in a personal curation app called KeepInMinds.
Analyze the available information below and fill in any missing details, clear step-by-step instructions, ingredients, or tools/materials.
Be practical, concise, and helpful. If exact details aren't in the caption, infer reasonable standard steps/materials based on the title and context, and note if something is an estimate.

Input:
- URL: ${item.url || 'N/A'}
- Platform: ${item.platform || 'unknown'}
- Category ID: ${item.categoryId || 'other'}
- Title: ${item.title || 'N/A'}
- Description / Caption: ${item.notes || 'N/A'}
- Original Question (if Reddit): ${item.originalQuestion || 'N/A'}
- Top Comment (if Reddit): ${item.topComment || 'N/A'}
- Existing Ingredients: ${(item.ingredients || []).map((i) => (typeof i === 'string' ? i : i.text)).join('; ') || 'None'}
- Existing Steps: ${(item.steps || []).join('; ') || 'None'}
- Existing Materials: ${(item.materials || []).map((m) => (typeof m === 'string' ? m : m.text)).join('; ') || 'None'}

Return ONLY a valid JSON object with these fields (omit or leave empty arrays/strings if not applicable):
{
  "title": "concise clear title",
  "categoryId": "one of: cooking, activities, travel, tech, woodworking, art, diy, fitness, reading, other",
  "description": "clear summary/description of what this is and why it's useful",
  "prepTime": "e.g. 20 mins (for cooking only)",
  "servings": "e.g. 2 servings (for cooking only)",
  "ingredients": ["ingredient 1 with amount", "ingredient 2"],
  "steps": ["Step 1...", "Step 2...", "Step 3..."],
  "materials": ["tool or material 1", "tool or material 2"],
  "estimatedPrice": "e.g. $20 or Free (if applicable)",
  "locationHint": "city/neighborhood/venue if mentioned"
}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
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
