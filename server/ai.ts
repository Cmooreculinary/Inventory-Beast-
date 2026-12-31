import { Problem, take, type Env } from './env.ts';

export const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo';

// Cloudflare gives the whole account 10,000 free neurons a day, shared with Fusebox. This is the most this app may use.
export const DAILY_NEURONS = 4000;
// https://developers.cloudflare.com/workers-ai/platform/pricing/
const IN = 9091 / 1e6, OUT = 27273 / 1e6;
const IMAGE_TOKENS = 1500;
const NEURONS_PER_AUDIO_MINUTE = 47;
const DAY = 86400_000;

const bucket = () => `neurons:${new Date().toISOString().slice(0, 10)}`;

async function spend<T>(env: Env, most: number, call: () => Promise<T>, used: (result: T) => number): Promise<T> {
  const key = bucket();
  if (!(await take(env, key, most, DAILY_NEURONS, 2 * DAY))) {
    throw new Problem(429, "Today's shared AI limit has been reached. Your inventory is safe. Please try again tomorrow.");
  }
  let actual = 0;
  try {
    const result = await call();
    actual = used(result);
    return result;
  } catch (err) {
    console.error('AI call failed:', err instanceof Error ? err.message : err);
    if (/\b(3036|4006)\b|daily free allocation/i.test(String(err))) {
      throw new Problem(429, "Today's free AI has been used up. Your inventory is safe. Please try again tomorrow.");
    }
    throw new Problem(502, 'The AI did not answer. Please try again in a minute.');
  } finally {
    await env.DB.prepare('UPDATE counters SET n = MAX(0, n - ?1) WHERE bucket = ?2').bind(most - Math.min(most, actual), key).run();
  }
}

export type Part = { text: string } | { image: string };
export type Turn = { role: 'user' | 'assistant'; parts: Part[] };
type Ask = { system: string; turns: Turn[]; maxTokens: number; schema?: Record<string, unknown>; temperature?: number };

/** Asks the model and returns its words, plus whether it ran out of room before finishing. */
export async function ask(env: Env, { system, turns, maxTokens, schema, temperature = 0.2 }: Ask): Promise<{ text: string; cut: boolean }> {
  const messages = [
    { role: 'system', content: system },
    ...turns.map(({ role, parts }) => ({
      role,
      content: parts.some((p) => 'image' in p)
        ? parts.map((p) => ('image' in p ? { type: 'image_url', image_url: { url: p.image } } : { type: 'text', text: p.text }))
        : parts.map((p) => ('text' in p ? p.text : '')).join('\n\n'),
    })),
  ];
  const parts = turns.flatMap((t) => t.parts);
  const letters = system.length + parts.reduce((n, p) => n + ('text' in p ? p.text.length : 0), 0);
  const images = parts.filter((p) => 'image' in p).length;
  const most = (letters / 2 + images * IMAGE_TOKENS) * IN + maxTokens * OUT;

  const result = await spend(env, most, () => env.AI.run(MODEL, {
    messages, max_tokens: maxTokens, temperature,
    chat_template_kwargs: { enable_thinking: false },
    ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } } } : {}),
  }), (r) => r?.usage?.neurons ?? (r?.usage ? r.usage.prompt_tokens * IN + r.usage.completion_tokens * OUT : most));

  const choice = result?.choices?.[0];
  const text = String(choice?.message?.content ?? '').trim();
  if (!text) throw new Problem(502, 'The AI did not answer. Please try again.');
  return { text, cut: choice?.finish_reason === 'length' };
}

export async function askJson<T>(env: Env, request: Ask & { schema: Record<string, unknown> }, tooLong: string): Promise<T> {
  const { text, cut } = await ask(env, request);
  if (cut) throw new Problem(422, tooLong);
  try {
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as T;
  } catch {
    throw new Problem(502, 'The AI gave an answer the app could not read. Please try again.');
  }
}

export async function transcribe(env: Env, base64: string): Promise<string> {
  // The length is not known up front, so a full 10 minutes is set aside and the rest is given back.
  const result = await spend(env, 10 * NEURONS_PER_AUDIO_MINUTE, () => env.AI.run(SPEECH_MODEL, { audio: base64 }),
    (r) => ((r?.transcription_info?.duration ?? 600) / 60) * NEURONS_PER_AUDIO_MINUTE);
  const text = String(result?.text ?? '').trim();
  if (!text) throw new Problem(422, 'No speech was heard in that recording.');
  return text;
}

/** Turns a PDF, Word, Excel, PowerPoint or text file into plain text. This conversion is free. */
export async function fileText(env: Env, blob: Blob, mimeType: string): Promise<string> {
  if (/^text\/plain|json/.test(mimeType)) return blob.text();
  const ext = mimeType.includes('pdf') ? 'pdf' : mimeType.includes('word') ? 'docx' : mimeType.includes('sheet') ? 'xlsx' : mimeType.includes('presentation') ? 'pptx' : 'csv';
  let result: any;
  try {
    result = await env.AI.toMarkdown({ name: `file.${ext}`, blob });
  } catch (err) {
    console.error('File conversion failed:', err instanceof Error ? err.message : err);
  }
  const text = result?.format !== 'error' ? String(result?.data ?? '').trim() : '';
  if (!text) throw new Problem(422, 'That file could not be read. If it is a scan, please upload a photo of it instead.');
  return text;
}
