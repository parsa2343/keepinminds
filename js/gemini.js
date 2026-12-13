// Gemini API integration (client-side using user's own Google AI Studio API key)

const GEMINI_KEY_STORAGE = 'keepinminds_gemini_key_v1';
const GEMINI_MODEL = 'gemini-2.5-flash-lite';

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
        temperature: 0,
        thinkingConfig: { thinkingBudget: 0 }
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

  const lines = [
    `URL: ${item.url || ''}`,
    `Platform: ${item.platform || ''}`,
    `Category: ${item.categoryId || 'other'}`,
    item.title ? `Title: ${clip(item.title, 140)}` : '',
    item.notes ? `Notes: ${clip(item.notes, 500)}` : '',
    item.originalQuestion ? `Question: ${clip(item.originalQuestion, 200)}` : '',
    item.topComment ? `TopComment: ${clip(item.topComment, 400)}` : ''
  ].filter(Boolean);

  const prompt = `Fill missing details concisely for this saved link as JSON:
${lines.join('\n')}

JSON keys (use [] or "" if N/A):
{"title":"","categoryId":"cooking|activities|travel|tech|woodworking|art|diy|fitness|reading|other","description":"short 1-2 sentence summary","prepTime":"","servings":"","ingredients":[""],"steps":[""],"materials":[""],"estimatedPrice":"","locationHint":""}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 512,
        thinkingConfig: { thinkingBudget: 0 },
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
