import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { installGuard } from './guard.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');

const DEFAULT_MODEL = 'gemini-helium';
const ALLOWED_MODELS = new Set([
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

const ALLOWED_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-3',
]);

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/json',
]);

const SYSTEM_INSTRUCTION = `You are the Culinary Operations AI and Kitchen Intelligence Specialist for "Inventory BEAST".
Your persona is knowledgeable, concise, and practical for executive chefs, F&B managers, and small business operators.
Focus on:
1. Inventory accuracy, par level optimization, cost control, and waste reduction.
2. Recipes, substitutions, invoice reconciliation, and vendor comparisons.
3. Clean, direct, actionable responses.`;

function getApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY;
}

function createClient(apiVersion?: string, timeoutMs?: number): GoogleGenAI {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const httpOptions: { headers: Record<string, string>; timeout?: number } = {
    headers: { 'User-Agent': 'aistudio-build' },
  };
  if (timeoutMs) {
    httpOptions.timeout = timeoutMs;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions,
  });
}

let cachedAi: GoogleGenAI | null = null;
let cachedAudioAi: GoogleGenAI | null = null;
let cachedMediaBetaAi: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function ensureClients() {
  const currentKey = getApiKey();
  if (!currentKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets (or your hosting environment).');
  }
  if (cachedKey !== currentKey) {
    cachedAi = createClient();
    cachedAudioAi = createClient('v1beta');
    cachedMediaBetaAi = createClient('v1beta', 300_000);
    cachedKey = currentKey;
  }
  return {
    ai: cachedAi!,
    audioAi: cachedAudioAi!,
    mediaBetaAi: cachedMediaBetaAi!,
  };
}

function resolveModel(model: unknown): string {
  if (typeof model === 'string' && ALLOWED_MODELS.has(model)) {
    return model;
  }
  return DEFAULT_MODEL;
}

function isAllowedInlineMime(mime: string, category: 'doc' | 'image' | 'audio' | 'video' | 'any'): boolean {
  if (category === 'image') return mime.startsWith('image/');
  if (category === 'audio') return mime.startsWith('audio/');
  if (category === 'video') return mime.startsWith('video/');
  if (category === 'doc') return ALLOWED_DOC_MIMES.has(mime) || mime.startsWith('image/');
  return (
    ALLOWED_DOC_MIMES.has(mime) ||
    mime.startsWith('image/') ||
    mime.startsWith('audio/') ||
    mime.startsWith('video/')
  );
}

function blockTypeForMime(mime: string): 'image' | 'audio' | 'video' | 'document' {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return 'document';
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
    if (fenced) {
      return JSON.parse(fenced[1]) as T;
    }
    throw new Error('Model did not return valid JSON.');
  }
}

function extractFullOutputText(interaction: any): string {
  if (Array.isArray(interaction?.steps)) {
    let text = '';
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            text += block.text;
          }
        }
      }
    }
    if (text.trim()) return text;
  }
  return typeof interaction?.output_text === 'string' ? interaction.output_text : '';
}

function extractThoughts(interaction: any): string[] {
  const thoughts: string[] = [];
  if (!Array.isArray(interaction?.steps)) return thoughts;
  for (const step of interaction.steps) {
    if (step?.type === 'thought' && Array.isArray(step.summary)) {
      const summaryText = step.summary
        .filter((c: any) => c?.type === 'text' && typeof c.text === 'string')
        .map((c: any) => c.text)
        .join('')
        .trim();
      if (summaryText) thoughts.push(summaryText);
    }
  }
  return thoughts;
}

type GroundingSource = {
  kind: 'web' | 'maps';
  title: string;
  url: string;
  snippets?: string[];
};

function extractGroundingSources(steps: any[] | undefined): GroundingSource[] {
  const byUrl = new Map<string, GroundingSource>();
  if (!Array.isArray(steps)) return [];

  for (const step of steps) {
    if (step?.type === 'google_maps_result' && Array.isArray(step.result)) {
      for (const res of step.result) {
        for (const place of res?.places ?? []) {
          if (typeof place?.url === 'string' && place.url) {
            const snippets = Array.isArray(place.review_snippets)
              ? place.review_snippets
                  .map((s: any) => (typeof s === 'string' ? s : s?.text || s?.snippet || ''))
                  .filter(Boolean)
                  .slice(0, 2)
              : undefined;
            byUrl.set(place.url, {
              kind: 'maps',
              title: typeof place.name === 'string' && place.name ? place.name : place.url,
              url: place.url,
              ...(snippets && snippets.length ? { snippets } : {}),
            });
          }
        }
      }
    } else if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block?.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations) {
            if (ann?.type === 'place_citation' && typeof ann.url === 'string' && ann.url) {
              if (!byUrl.has(ann.url)) {
                const snippets = Array.isArray(ann.review_snippets)
                  ? ann.review_snippets
                      .map((s: any) => (typeof s === 'string' ? s : s?.text || s?.snippet || ''))
                      .filter(Boolean)
                      .slice(0, 2)
                  : undefined;
                byUrl.set(ann.url, {
                  kind: 'maps',
                  title: typeof ann.name === 'string' && ann.name ? ann.name : ann.url,
                  url: ann.url,
                  ...(snippets && snippets.length ? { snippets } : {}),
                });
              }
            } else if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url) {
              if (!byUrl.has(ann.url)) {
                byUrl.set(ann.url, {
                  kind: 'web',
                  title: typeof ann.title === 'string' && ann.title ? ann.title : ann.url,
                  url: ann.url,
                });
              }
            }
          }
        }
      }
    }
  }
  return Array.from(byUrl.values());
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const anyErr = err as any;
  const status = typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
    ? anyErr.status
    : 500;
  const message =
    err instanceof Error
      ? err.message
      : typeof anyErr?.message === 'string'
        ? anyErr.message
        : 'Unexpected server error.';
  return { status, message };
}

function sendError(res: Response, err: unknown) {
  const { status, message } = formatApiError(err);
  res.status(status).json({ error: message });
}

const INVENTORY_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'The name of the inventory item.' },
    quantity: { type: 'string', description: 'Quantity as a string (e.g., "5", "1 dozen").' },
    unit: { type: 'string', description: 'Unit of measurement (e.g., kg, lbs, case, each).' },
    price: { type: 'number', description: 'Estimated wholesale price per unit.' },
    distributor: { type: 'string', description: 'Distributor if mentioned, otherwise empty string.' },
    supplier: { type: 'string', description: 'Supplier if mentioned, otherwise empty string.' },
    previousStock: { type: 'string', description: 'Previous stock count if mentioned, otherwise empty string.' },
  },
  required: ['name', 'quantity', 'unit', 'price'],
};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
installGuard(app, IS_PROD);
app.use(express.json({ limit: '25mb' }));

// Optional strict CORS allowlist (same-origin requests via Cloudflare Pages proxy need no CORS headers)
const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
if (allowedOrigin) {
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && origin === allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
}

// Health check for Fly.io & Cloudflare
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    hasGeminiKey: Boolean(getApiKey()),
  });
});

// Parse text, image, or invoice document into structured inventory items
app.post('/api/inventory/parse', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { mode, text, location, model, fileData, mimeType } = req.body ?? {};
    const targetModel = resolveModel(model);
    const safeLocation = typeof location === 'string' && location.trim() ? location.trim() : 'New York, NY';

    if (mode === 'text') {
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text input is required.' });
        return;
      }
      const interaction = await ai.interactions.create({
        model: targetModel,
        input: `Parse the following unstructured inventory list for a Food & Beverage business located in ${safeLocation}. Identify each item's name, quantity, unit, optional distributor/supplier/previousStock, and estimate a realistic wholesale market price per unit for that location. Ignore invalid entries.\n\nInventory List:\n"${text.trim()}"`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: { type: 'array', items: INVENTORY_ITEM_SCHEMA },
        },
      });
      const items = parseJsonSafe<any[]>(interaction.output_text, []);
      res.json({ items: Array.isArray(items) ? items : [] });
      return;
    }

    if (typeof fileData !== 'string' || !fileData || typeof mimeType !== 'string' || !isAllowedInlineMime(mimeType, 'doc')) {
      res.status(400).json({ error: 'A valid image, PDF, DOCX, XLSX, PPTX, CSV, or TXT file is required.' });
      return;
    }

    const blockType = blockTypeForMime(mimeType);

    if (mode === 'image') {
      const interaction = await ai.interactions.create({
        model: targetModel,
        input: [
          { type: blockType, mime_type: mimeType, data: fileData },
          {
            type: 'text',
            text: `Analyze this image of shelf/storage inventory items for a Food & Beverage business in ${safeLocation}. Identify each distinct product, estimate its quantity and unit, capture any visible distributor/supplier/previousStock, and estimate a realistic wholesale unit price for that location.`,
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: { type: 'array', items: INVENTORY_ITEM_SCHEMA },
        },
      });
      const items = parseJsonSafe<any[]>(interaction.output_text, []);
      res.json({ items: Array.isArray(items) ? items : [] });
      return;
    }

    if (mode === 'invoice') {
      const interaction = await ai.interactions.create({
        model: targetModel,
        input: [
          { type: blockType, mime_type: mimeType, data: fileData },
          {
            type: 'text',
            text: 'Analyze this distributor invoice or price sheet (image, PDF, spreadsheet, or document). Identify the distributor/vendor name and extract all product line items (name, quantity, unit, price per unit). Ignore taxes, delivery fees, and totals.',
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              distributorName: { type: 'string', description: 'Distributor or vendor name.' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    quantity: { type: 'string' },
                    unit: { type: 'string' },
                    price: { type: 'number' },
                  },
                  required: ['name', 'quantity', 'unit', 'price'],
                },
              },
            },
            required: ['distributorName', 'items'],
          },
        },
      });
      const parsed = parseJsonSafe<{ distributorName: string; items: any[] }>(interaction.output_text, {
        distributorName: 'Manual',
        items: [],
      });
      res.json(parsed);
      return;
    }

    res.status(400).json({ error: 'Invalid parse mode. Use "text", "image", or "invoice".' });
  } catch (err) {
    sendError(res, err);
  }
});

// Export formatting
app.post('/api/inventory/export', async (req: Request, res: Response) => {
  try {
    const { items, format, model } = req.body ?? {};
    if (!Array.isArray(items)) {
      res.status(400).json({ error: 'Items array is required.' });
      return;
    }
    if (format === 'JSON') {
      res.json({ content: JSON.stringify(items, null, 2) });
      return;
    }
    const { ai } = ensureClients();
    const cleanItems = items.map(({ id: _id, ...rest }: any) => rest);
    const prompt =
      format === 'CSV'
        ? `Convert this JSON inventory data into clean CSV with header: Name,Quantity,Unit,Price,Cost,Supplier,Distributor,Par Level,Previous Stock. Return only the CSV.\n\n${JSON.stringify(cleanItems)}`
        : `Convert this JSON inventory data into a clean human-readable list formatted as "- [Quantity] [Unit] of [Name] @ $[Price]/[Unit] (Cost: $[Cost], Supplier: [Supplier], Distributor: [Distributor], Par: [Par Level], Prev: [Previous Stock])".\n\n${JSON.stringify(cleanItems)}`;

    const interaction = await ai.interactions.create({
      model: resolveModel(model),
      input: prompt,
      store: false,
    });
    res.json({ content: interaction.output_text ?? '' });
  } catch (err) {
    sendError(res, err);
  }
});

// Unit conversion (fast)
app.post('/api/inventory/unit-convert', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { itemName, quantity, fromUnit, toUnit, location } = req.body ?? {};
    if (!itemName || !quantity || !fromUnit || !toUnit) {
      res.status(400).json({ error: 'itemName, quantity, fromUnit, and toUnit are required.' });
      return;
    }
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `For the F&B item "${itemName}" in ${location || 'US'}, convert ${quantity} ${fromUnit} to ${toUnit}. Return ONLY the numeric value, or "N/A" if ambiguous or impossible.`,
      store: false,
    });
    const value = (interaction.output_text ?? '').trim();
    if (!value || value.toUpperCase() === 'N/A' || Number.isNaN(Number.parseFloat(value))) {
      res.status(400).json({ error: `Cannot convert "${fromUnit}" to "${toUnit}" for this item.` });
      return;
    }
    res.json({ quantity: value });
  } catch (err) {
    sendError(res, err);
  }
});

// Unit suggestions (fast)
app.post('/api/inventory/unit-suggestions', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { itemName, currentUnit, location } = req.body ?? {};
    if (!itemName) {
      res.status(400).json({ error: 'itemName is required.' });
      return;
    }
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `For the F&B item "${itemName}" in ${location || 'US'} (current unit: "${currentUnit || ''}"), suggest 5 common alternative counting units (e.g. case, kg, lb, bottle, each).`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: { type: 'array', items: { type: 'string' } },
      },
    });
    const suggestions = parseJsonSafe<string[]>(interaction.output_text, []);
    res.json({ suggestions: Array.isArray(suggestions) ? suggestions.filter((s) => typeof s === 'string') : [] });
  } catch (err) {
    sendError(res, err);
  }
});

// Inventory analytics report
app.post('/api/inventory/analyze', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { items, model } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Add at least one inventory item before running analytics.' });
      return;
    }
    const cleanItems = items.map(({ id: _id, ...rest }: any) => rest);
    const interaction = await ai.interactions.create({
      model: resolveModel(model),
      system_instruction: SYSTEM_INSTRUCTION,
      input: `Analyze this F&B inventory JSON and produce a concise, actionable markdown report with:
1. Overall Summary (unique items, total value)
2. Categorical Breakdown table (Category, Total Value $, Item Count)
3. Top 5 Most Valuable Items & Spending Alerts
4. Overstock / Low-Stock Risks & Cost-Saving Actions

Inventory JSON:
${JSON.stringify(cleanItems)}`,
      store: false,
    });
    res.json({ text: extractFullOutputText(interaction) });
  } catch (err) {
    sendError(res, err);
  }
});

// Analyze documents & files (PDF, DOCX, XLSX, PPTX, image, video, audio)
app.post('/api/analyze/file', async (req: Request, res: Response) => {
  try {
    const { ai, audioAi } = ensureClients();
    const { fileData, mimeType, prompt, task, model } = req.body ?? {};
    if (typeof fileData !== 'string' || !fileData || typeof mimeType !== 'string' || !isAllowedInlineMime(mimeType, 'any')) {
      res.status(400).json({ error: 'Supported file data and MIME type are required.' });
      return;
    }

    const blockType = blockTypeForMime(mimeType);

    if (task === 'transcribe' && blockType === 'audio') {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', mime_type: mimeType, data: fileData },
          { type: 'text', text: typeof prompt === 'string' && prompt.trim() ? prompt.trim() : 'Transcribe this audio accurately.' },
        ],
        store: false,
      });
      res.json({ text: interaction.output_text ?? '' });
      return;
    }

    const effectivePrompt =
      task === 'summarize'
        ? 'Summarize the key points, figures, dates, and action items from this file.'
        : task === 'extract'
          ? 'Extract the key structured data (tables, line items, pricing, vendors, totals, or metrics) from this file as clean markdown tables and bullet lists.'
          : typeof prompt === 'string' && prompt.trim()
            ? prompt.trim()
            : 'Analyze this file and answer with key findings grounded in its contents.';

    const interaction = await ai.interactions.create({
      model: task === 'doc' ? 'gemini-helium' : resolveModel(model),
      system_instruction: 'Ground every answer strictly in the uploaded file content. Be concise and accurate.',
      input: [
        { type: blockType, mime_type: mimeType, data: fileData },
        { type: 'text', text: effectivePrompt },
      ],
      store: false,
    });
    res.json({ text: extractFullOutputText(interaction) });
  } catch (err) {
    sendError(res, err);
  }
});

// Multi-turn chatbot with SSE streaming, Search Grounding, and Maps Grounding
app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { messages, mode, model, latLng } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const selectedModel = resolveModel(model);
    const input = messages
      .filter((m: any) => m && typeof m.text === 'string' && m.text.trim())
      .map((m: any) =>
        m.sender === 'bot'
          ? {
              type: 'model_output' as const,
              content: [{ type: 'text' as const, text: String(m.text) }],
            }
          : {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: String(m.text) }],
            }
      );

    if (input.length === 0) {
      res.status(400).json({ error: 'At least one non-empty message is required.' });
      return;
    }

    const tools: any[] = [];
    let effectiveModel = selectedModel;
    if (mode === 'search') {
      effectiveModel = 'gemini-helium';
      tools.push({ type: 'google_search' });
    } else if (mode === 'maps') {
      effectiveModel = 'gemini-helium';
      const mapsTool: Record<string, any> = { type: 'google_maps' };
      if (latLng && typeof latLng.latitude === 'number' && typeof latLng.longitude === 'number') {
        mapsTool.latitude = latLng.latitude;
        mapsTool.longitude = latLng.longitude;
      }
      tools.push(mapsTool);
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, any>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const stream = await ai.interactions.create({
        model: effectiveModel,
        input,
        system_instruction: SYSTEM_INSTRUCTION,
        ...(tools.length ? { tools } : {}),
        stream: true,
        store: false,
      });

      const collectedSteps: any[] = [];
      for await (const event of stream as any) {
        if (event?.event_type === 'step.delta' && event?.delta?.type === 'text' && event.delta.text) {
          writeEvent({ type: 'delta', text: event.delta.text });
        } else if (event?.event_type === 'step.stop' && event?.step) {
          collectedSteps.push(event.step);
        } else if (event?.event_type === 'interaction.completed' && Array.isArray(event?.interaction?.steps)) {
          collectedSteps.push(...event.interaction.steps);
        }
      }

      const sources = extractGroundingSources(collectedSteps);
      if (sources.length > 0) {
        writeEvent({ type: 'sources', sources });
      }
      writeEvent({ type: 'done' });
    } catch (streamErr) {
      const { message } = formatApiError(streamErr);
      writeEvent({ type: 'error', error: message });
    } finally {
      res.end();
    }
  } catch (err) {
    sendError(res, err);
  }
});

// Single-speaker TTS (returns WAV base64 via gemini-3.8-flash-lite-tts)
app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    const { audioAi } = ensureClients();
    const { text } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: text.trim().slice(0, 2000),
          annotations: [{ type: 'speech_metadata', style: 'Clear, helpful kitchen assistant' }],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ language: 'en-US', voice: 'Kore' }],
      },
      store: false,
    });
    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'No audio data returned.' });
      return;
    }
    res.json({ data: audio.data, mimeType: audio.mime_type || 'audio/wav' });
  } catch (err) {
    sendError(res, err);
  }
});

// Autonomous Deep Research (start background job + poll status)
app.post('/api/research/start', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { query } = req.body ?? {};
    if (typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Research query is required.' });
      return;
    }
    const interaction = await ai.interactions.create({
      agent: 'deep-research-preview-04-2026',
      input: query.trim(),
      agent_config: {
        type: 'deep-research',
        thinking_summaries: 'auto',
      },
      background: true,
    });
    res.json({ interactionId: interaction.id, status: interaction.status || 'in_progress' });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/research/:id', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const id = req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ error: 'Research interaction ID is required.' });
      return;
    }
    const result = await ai.interactions.get(id);
    const status = result.status || 'in_progress';
    const thoughts = extractThoughts(result);
    const text = status === 'completed' ? extractFullOutputText(result) : '';
    const sources = status === 'completed' ? extractGroundingSources(result.steps) : [];
    res.json({
      interactionId: result.id,
      status,
      thoughts,
      text,
      sources,
      error: (result as any).error || null,
    });
  } catch (err) {
    sendError(res, err);
  }
});

// Smart semantic & multimodal search/match using gemini-embedding-2
app.post('/api/search/match', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { queryText, fileData, mimeType, items } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Provide inventory items to search.' });
      return;
    }
    const queryContents: any[] = [];
    if (typeof queryText === 'string' && queryText.trim()) {
      queryContents.push(queryText.trim());
    }
    if (typeof fileData === 'string' && fileData && typeof mimeType === 'string' && isAllowedInlineMime(mimeType, 'any')) {
      queryContents.push({ inlineData: { data: fileData, mimeType } });
    }
    if (queryContents.length === 0) {
      res.status(400).json({ error: 'Provide a text query, image, or audio clip to match.' });
      return;
    }

    const cappedItems = items.slice(0, 60);
    const itemTexts = cappedItems.map((it: any) =>
      [it.name, it.unit, it.distributor, it.supplier, it.price != null ? `$${it.price}` : '']
        .filter(Boolean)
        .join(' | ')
    );

    const [queryRes, itemRes] = await Promise.all([
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: queryContents,
      }),
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: itemTexts,
      }),
    ]);

    const queryVectors = (queryRes.embeddings ?? []).map((e: any) => e.values ?? []).filter((v: number[]) => v.length > 0);
    if (!queryVectors.length) {
      res.status(502).json({ error: 'Could not compute query embedding.' });
      return;
    }

    // Average multiple query embeddings when combining text + media
    const dims = queryVectors[0].length;
    const avgQuery = new Array<number>(dims).fill(0);
    for (const vec of queryVectors) {
      for (let i = 0; i < dims; i++) avgQuery[i] += vec[i] / queryVectors.length;
    }

    const itemVectors = itemRes.embeddings ?? [];
    const matches = cappedItems
      .map((item: any, idx: number) => ({
        id: item.id,
        score: cosineSimilarity(avgQuery, itemVectors[idx]?.values ?? []),
      }))
      .sort((a: { score: number }, b: { score: number }) => b.score - a.score);

    res.json({ matches });
  } catch (err) {
    sendError(res, err);
  }
});

// Image generation/editing
app.post('/api/creative/image', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const { prompt, aspectRatio, imageSize, model, fileData, mimeType } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }
    const imageModel = typeof model === 'string' && ALLOWED_IMAGE_MODELS.has(model)
      ? model
      : 'gemini-3.1-flash-lite-image';

    const inputParts: any[] = [];
    if (typeof fileData === 'string' && fileData && typeof mimeType === 'string' && mimeType.startsWith('image/')) {
      inputParts.push({ type: 'image', mime_type: mimeType, data: fileData });
    }
    inputParts.push({ type: 'text', text: prompt.trim() });

    const responseFormat: Record<string, any> = {
      type: 'image',
      aspect_ratio: typeof aspectRatio === 'string' ? aspectRatio : '1:1',
    };
    if (imageModel === 'gemini-nano-banana-3' && ['1K', '2K', '4K'].includes(imageSize)) {
      responseFormat.image_size = imageSize;
    }

    const interaction = await ai.interactions.create({
      model: imageModel,
      input: inputParts,
      response_format: responseFormat as any,
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({ error: 'No image data returned.' });
      return;
    }
    res.json({ url: `data:${img.mime_type || 'image/png'};base64,${img.data}` });
  } catch (err) {
    sendError(res, err);
  }
});

// Video generation (Omni Flash via dedicated v1beta client)
app.post('/api/creative/video', async (req: Request, res: Response) => {
  try {
    const { mediaBetaAi } = ensureClients();
    const { prompt, aspectRatio, fileData, mimeType } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }
    if (typeof fileData !== 'string' || !fileData || typeof mimeType !== 'string' || !mimeType.startsWith('image/')) {
      res.status(400).json({ error: 'A source image is required to animate.' });
      return;
    }
    const interaction = await mediaBetaAi.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: [
          { type: 'image', mime_type: mimeType, data: fileData },
          { type: 'text', text: prompt.trim() },
        ],
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: aspectRatio === '9:16' ? '9:16' : '16:9',
          duration: '6s',
          resolution: '720p',
        },
      },
      { timeout: 300_000 }
    );

    const video = interaction.output_video;
    if (video?.data) {
      res.json({ url: `data:${video.mime_type || 'video/mp4'};base64,${video.data}` });
      return;
    }
    if (video?.uri) {
      const parsedUri = new URL(video.uri);
      if (parsedUri.protocol !== 'https:' || parsedUri.hostname !== 'generativelanguage.googleapis.com') {
        res.status(502).json({ error: 'Unexpected video output host.' });
        return;
      }
      const upstream = await fetch(parsedUri, {
        headers: { 'x-goog-api-key': getApiKey() ?? '' },
      });
      if (!upstream.ok) {
        res.status(502).json({ error: `Video download failed: HTTP ${upstream.status}` });
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.json({ url: `data:${video.mime_type || 'video/mp4'};base64,${buf.toString('base64')}` });
      return;
    }
    res.status(502).json({ error: 'No video output returned.' });
  } catch (err) {
    sendError(res, err);
  }
});

// Product summary
app.post('/api/summary', async (req: Request, res: Response) => {
  try {
    const { ai } = ensureClients();
    const interaction = await ai.interactions.create({
      model: resolveModel(req.body?.model),
      input: `Generate a concise one-page markdown product spec for "Inventory BEAST" highlighting:
- Dynamic Inventory Table (sorting, filtering, bulk edits, low-stock highlights, local persistence)
- AI Data Entry (text, voice dictation, shelf photos, invoices in PDF/DOCX/XLSX/PPTX)
- Document & File Analyzer, Deep Research agent, Semantic & Multimodal Search/Match
- Multi-turn AI Assistant with Google Search and Google Maps grounding
- Creative Studio (image generation/editing and video animation)
- Ready for Fly.io & Cloudflare deployment`,
      store: false,
    });
    res.json({ text: extractFullOutputText(interaction) });
  } catch (err) {
    sendError(res, err);
  }
});

// Reject unknown API routes with JSON 404
app.all('/api/{*splat}', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  if (!IS_PROD && fs.existsSync(path.resolve(ROOT_DIR, 'vite.config.ts'))) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Inventory BEAST server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
