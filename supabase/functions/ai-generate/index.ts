import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isBodyWithinLimit, MAX_REQUEST_BODY_BYTES, validateAiRequest } from './validation.ts';
import { buildStoryPrompt } from './story-prompt.ts';
import {
  normalizeProviderError,
  providerFailureLog,
  providerHttpError,
  ProviderRequestError,
} from './provider-diagnostics.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const fail = (message: string, status = 500) => json({ error: { message } }, status);
const providerMessage = (status: number) => status === 429 ? 'The AI service is busy. Please try again shortly.' : status === 401 || status === 403 ? 'The AI provider rejected this request.' : 'The AI provider could not complete the request.';
const getText = (data: any) => data?.candidates?.[0]?.content?.parts?.map((part: any) => part?.text || '').join('').trim();
const PROVIDER_TIMEOUT_MS = 25_000;

/** Bound upstream work so one unavailable provider cannot exhaust the function. */
async function providerFetch(url: string, init: RequestInit = {}, timeoutMs = PROVIDER_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

const parseStory = (text: string) => {
  const cleaned = text.replace(/^```[\w]*\n?|```/g, '').trim();
  try {
    const story = JSON.parse(cleaned);
    if (typeof story?.title === 'string' && typeof story?.content === 'string') return { title: story.title.trim(), content: story.content.trim() };
  } catch { /* Providers occasionally return plain text despite the JSON instruction. */ }
  const lines = cleaned.split('\n');
  return { title: (lines[0] || 'Your Story').replace(/^#\s*/, '').slice(0, 120).trim() || 'Your Story', content: lines.slice(1).join('\n').trim() || cleaned };
};

async function geminiText(prompt: string, apiKey: string) {
  const response = await providerFetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${encodeURIComponent(apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.8, topK: 40, topP: 0.95, maxOutputTokens: 4096 } }) });
  if (!response.ok) throw await providerHttpError(response, 'Gemini', apiKey, providerMessage(response.status));
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ProviderRequestError({
      provider: 'Gemini',
      status: response.status,
      code: 'INVALID_JSON_RESPONSE',
      message: 'Provider returned an invalid JSON response.',
    });
  }
  const text = getText(data);
  if (!text) throw new ProviderRequestError({
    provider: 'Gemini',
    status: response.status,
    code: 'EMPTY_RESPONSE',
    message: 'Provider returned an empty response.',
  });
  return text;
}

async function openRouterText(prompt: string, apiKey: string, system: string, maxTokens: number) {
  const models = ['openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku', 'mistralai/mistral-small-latest'];
  let lastError: Error | undefined;
  for (const model of models) {
    try {
      const response = await providerFetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ model, temperature: 0.3, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }) });
      if (!response.ok) throw await providerHttpError(response, 'OpenRouter', apiKey, providerMessage(response.status), model);
      let data: unknown;
      try {
        data = await response.json();
      } catch {
        throw new ProviderRequestError({
          provider: 'OpenRouter',
          model,
          status: response.status,
          code: 'INVALID_JSON_RESPONSE',
          message: 'Provider returned an invalid JSON response.',
        });
      }
      const text = (data as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
      if (typeof text === 'string' && text.trim()) return text.trim();
      throw new ProviderRequestError({
        provider: 'OpenRouter',
        model,
        status: response.status,
        code: 'EMPTY_RESPONSE',
        message: 'Provider returned an empty response.',
      });
    } catch (error) {
      const failure = normalizeProviderError(error, 'OpenRouter', apiKey, model);
      console.error('Story provider attempt failed', providerFailureLog(failure, 'OPENROUTER_API_KEY', true));
      lastError = failure;
    }
  }
  throw lastError || new Error('The AI provider failed.');
}

function toBase64(bytes: Uint8Array) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let index = 0; index < bytes.length; index += chunkSize) binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  return btoa(binary);
}

async function pollinationsImage(prompt: string, apiKey: string) {
  const url = `https://gen.pollinations.ai/image/${encodeURIComponent(prompt.trim().slice(0, 500))}?key=${encodeURIComponent(apiKey)}&width=1024&height=1024&model=flux&nologo=true&seed=${crypto.getRandomValues(new Uint32Array(1))[0]}`;
  let response: Response;
  try {
    response = await providerFetch(url);
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') {
      throw new Error('Pollinations request timed out after 25 seconds.');
    }
    throw error;
  }
  if (!response.ok) {
    let detail = '';
    try {
      const encodedApiKey = encodeURIComponent(apiKey);
      detail = (await response.text())
        .replaceAll(apiKey, '[redacted]')
        .replaceAll(encodedApiKey, '[redacted]')
        .replace(/https?:\/\/\S+/gi, '[url]')
        .replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200);
    } catch {
      // Use the status-only message when the provider body cannot be read.
    }
    throw new Error(`Pollinations returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 100) throw new Error('The image provider returned an empty image.');
  return `data:image/png;base64,${toBase64(bytes)}`;
}

async function geminiImage(prompt: string, apiKey: string) {
  const response = await providerFetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent?key=${encodeURIComponent(apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'], temperature: 0.8 } }) });
  if (!response.ok) throw new Error(providerMessage(response.status));
  const image = (await response.json())?.candidates?.[0]?.content?.parts?.find((part: any) => part?.inlineData)?.inlineData;
  if (!image?.data) throw new Error('The image provider returned no image.');
  return `data:${image.mimeType || 'image/png'};base64,${image.data}`;
}

async function stabilityImage(prompt: string, apiKey: string) {
  const response = await providerFetch('https://api.stability.ai/v1/generation/stable-diffusion-xl-1024-v1-0/text-to-image', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ text_prompts: [{ text: prompt, weight: 1 }, { text: 'text, watermark, signature, logo, frame, border, caption', weight: -1 }], cfg_scale: 7, height: 1024, width: 1024, samples: 1, steps: 35 }) });
  if (!response.ok) throw new Error(providerMessage(response.status));
  const base64 = (await response.json())?.artifacts?.[0]?.base64;
  if (!base64) throw new Error('The image provider returned no image.');
  return `data:image/png;base64,${base64}`;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return fail('Method not allowed.', 405);
  const authorization = request.headers.get('Authorization');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!authorization || !supabaseUrl || !supabaseAnonKey) return fail('Unauthorized.', 401);

  const supabase = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return fail('Please sign in to use AI generation.', 401);

  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
      return fail('Request body is too large.', 413);
    }

    const rawBody = await request.text();
    if (!isBodyWithinLimit(rawBody)) return fail('Request body is too large.', 413);

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return fail('Request body must be valid JSON.', 400);
    }

    const validated = validateAiRequest(parsedBody);
    if (!validated.ok) return fail(validated.message, 400);

    const { action, prompt, audienceMode, story } = validated.value;
    const quotaAction = action === 'story' ? 'story' : action === 'image-brief' ? 'image-brief' : 'image';
    const { data: quotaAllowed, error: quotaError } = await supabase.rpc('consume_ai_generation_quota', {
      p_action: quotaAction,
    });
    if (quotaError) {
      console.error('AI quota check failed', {
        userId: user.id,
        code: quotaError.code,
        message: quotaError.message,
      });
      return fail('The AI service is temporarily unavailable. Please try again.', 503);
    }
    if (!quotaAllowed) return fail('Daily AI generation limit reached. Please try again tomorrow.', 429);

    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const openRouterKey = Deno.env.get('OPENROUTER_API_KEY');

    if (action === 'story') {
      const textPrompt = buildStoryPrompt(prompt, audienceMode!);
      console.info('Story provider configuration', {
        providers: [
          { provider: 'Gemini', envVar: 'GEMINI_API_KEY', envConfigured: Boolean(geminiKey) },
          { provider: 'OpenRouter', envVar: 'OPENROUTER_API_KEY', envConfigured: Boolean(openRouterKey) },
        ],
        order: ['Gemini', 'OpenRouter'],
      });
      if (geminiKey) {
        try {
          return json(parseStory(await geminiText(textPrompt, geminiKey)));
        } catch (error) {
          const failure = normalizeProviderError(error, 'Gemini', geminiKey);
          console.error('Story provider attempt failed', providerFailureLog(failure, 'GEMINI_API_KEY', true));
        }
      }
      if (openRouterKey) {
        try {
          return json(parseStory(await openRouterText(textPrompt, openRouterKey, 'You are a precise story-writing assistant. Return strict JSON with title and content only.', 4000)));
        } catch {
          // Each OpenRouter model attempt is logged inside openRouterText.
        }
      }
      console.error('Story generation failed', {
        providerConfiguration: {
          GEMINI_API_KEY: Boolean(geminiKey),
          OPENROUTER_API_KEY: Boolean(openRouterKey),
        },
      });
      return fail('Story generation is temporarily unavailable. Please try again shortly.', 503);
    }

    if (action === 'image-brief') {
      const style = audienceMode === 'child' ? 'children book illustration, bright, colorful, friendly' : 'cinematic, detailed, dramatic composition';
      const briefPrompt = `Topic: "${prompt}". Story excerpt: ${story!.replace(/\s+/g, ' ').slice(0, 900)}. Output one single-line cover-image prompt with no text, logos, or watermarks. Style: ${style}.`;
      if (openRouterKey) try { return json({ prompt: await openRouterText(briefPrompt, openRouterKey, 'You are a visual prompt engineer. Output one concise image prompt only.', 300) }); } catch { /* try Gemini */ }
      if (geminiKey) try { return json({ prompt: await geminiText(briefPrompt, geminiKey) }); } catch { /* client uses local fallback */ }
      return fail('Image prompt generation is temporarily unavailable.', 503);
    }

    if (action === 'image') {
      const attempts: Array<{ name: string; generate: () => Promise<string> }> = [];
      const pollinationsKey = Deno.env.get('POLLINATIONS_API_KEY');
      const stabilityKey = Deno.env.get('STABILITY_API_KEY');
      if (pollinationsKey) attempts.push({ name: 'Pollinations', generate: () => pollinationsImage(prompt, pollinationsKey) });
      if (geminiKey) attempts.push({ name: 'Gemini', generate: () => geminiImage(prompt, geminiKey) });
      if (stabilityKey) attempts.push({ name: 'Stability', generate: () => stabilityImage(prompt, stabilityKey) });
      console.info('Image provider configuration', { providersConfigured: attempts.map((attempt) => attempt.name) });
      for (const attempt of attempts) {
        try {
          return json({ imageUrl: await attempt.generate() });
        } catch (error) {
          console.error('Image provider failed', {
            provider: attempt.name,
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
      console.error('All image providers failed', { providersAttempted: attempts.map((attempt) => attempt.name) });
      return fail('Image generation is temporarily unavailable. You can try again from the story screen.', 503);
    }

    if (action === 'banana-image') {
      const url = Deno.env.get('BANANA_API_URL');
      const key = Deno.env.get('BANANA_API_KEY');
      if (!url || !key) return fail('Banana image generation is not configured.', 503);
      const response = await providerFetch(url, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ prompt }) });
      if (!response.ok) return fail(providerMessage(response.status), 503);
      const data = await response.json();
      const image = data?.image_base64 || data?.image || data?.artifacts?.[0]?.base64;
      if (typeof image !== 'string') return fail('The image provider returned no image.', 503);
      return json({ imageUrl: image.startsWith('data:') ? image : `data:image/png;base64,${image}` });
    }
    return fail('Unsupported AI request.', 400);
  } catch (error) {
    console.error('AI function error', { message: error instanceof Error ? error.message : 'Unknown error' });
    return fail('The AI service is unavailable. Please try again.', 500);
  }
});
