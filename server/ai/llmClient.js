/**
 * Unified LLM client supporting Gemini, Groq, and OpenRouter.
 * Always enforces a strict timeout and returns null on any error/missing key
 * so callers fall back cleanly to the deterministic grounded engine.
 */

export function resolveProvider(config) {
  const pref = config.llmProvider || 'auto';
  if (pref === 'gemini' && config.geminiApiKey) return 'gemini';
  if (pref === 'groq' && config.groqApiKey) return 'groq';
  if (pref === 'openrouter' && config.openrouterApiKey) return 'openrouter';
  if (pref === 'auto') {
    if (config.geminiApiKey) return 'gemini';
    if (config.groqApiKey) return 'groq';
    if (config.openrouterApiKey) return 'openrouter';
  }
  return null;
}

export async function callLLM({ config, systemPrompt, userPrompt, maxTokens = 220, temperature = 0.2 }) {
  const provider = resolveProvider(config);
  if (!provider) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.llmTimeoutMs || 4000);

  try {
    if (provider === 'gemini') {
      const model = config.geminiModel || 'gemini-2.0-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature,
          },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { text, engine: 'gemini' } : null;
    }

    if (provider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.groqApiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.groqModel || 'llama-3.1-8b-instant',
          max_tokens: maxTokens,
          temperature,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      return text ? { text, engine: 'groq' } : null;
    }

    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openrouterApiKey}`,
          'HTTP-Referer': 'https://krikbuzz.live',
          'X-Title': 'Krikbuzz Live',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.openrouterModel || 'meta-llama/llama-3.1-8b-instruct:free',
          max_tokens: maxTokens,
          temperature,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      return text ? { text, engine: 'openrouter' } : null;
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
