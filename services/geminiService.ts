import { InventoryItem, ExportFormat } from '../types';

export type ChatMessagePayload = {
  sender: 'user' | 'bot';
  text: string;
};

export type GroundingSource = {
  kind: 'web' | 'maps';
  title: string;
  url: string;
  snippets?: string[];
};

export type ResearchStatus = {
  interactionId: string;
  status: string;
  thoughts: string[];
  text: string;
  sources: GroundingSource[];
  error: string | null;
};

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  webm: 'audio/webm',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};

function resolveMimeType(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

const fileToBase64 = (file: File): Promise<{ data: string; mimeType: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('Could not read file contents.'));
        return;
      }
      resolve({ data: base64, mimeType: resolveMimeType(file) });
    };
    reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
    reader.readAsDataURL(file);
  });

async function postJson<T>(url: string, body: Record<string, any>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Request failed (${res.status}).`);
  }
  return payload as T;
}

export const processInvoiceImage = async (
  invoiceFile: File,
  model: string
): Promise<{
  distributorName: string;
  items: Omit<InventoryItem, 'id' | 'parLevel' | 'previousStock' | 'distributor' | 'supplier' | 'cost'>[];
}> => {
  const { data, mimeType } = await fileToBase64(invoiceFile);
  return postJson('/api/inventory/parse', {
    mode: 'invoice',
    fileData: data,
    mimeType,
    model,
  });
};

export const processTextInventory = async (text: string, location: string, model: string): Promise<any[]> => {
  const res = await postJson<{ items: any[] }>('/api/inventory/parse', {
    mode: 'text',
    text,
    location,
    model,
  });
  return res.items;
};

export const processImageInventory = async (imageFile: File, location: string, model: string): Promise<any[]> => {
  const { data, mimeType } = await fileToBase64(imageFile);
  const res = await postJson<{ items: any[] }>('/api/inventory/parse', {
    mode: 'image',
    fileData: data,
    mimeType,
    location,
    model,
  });
  return res.items;
};

export const formatInventoryForExport = async (
  items: InventoryItem[],
  format: ExportFormat,
  model: string
): Promise<string> => {
  if (format === ExportFormat.JSON) {
    return JSON.stringify(items, null, 2);
  }
  const res = await postJson<{ content: string }>('/api/inventory/export', {
    items,
    format,
    model,
  });
  return res.content;
};

export const convertUnit = async (
  itemName: string,
  quantity: string,
  fromUnit: string,
  toUnit: string,
  location: string
): Promise<string> => {
  const res = await postJson<{ quantity: string }>('/api/inventory/unit-convert', {
    itemName,
    quantity,
    fromUnit,
    toUnit,
    location,
  });
  return res.quantity;
};

export const getUnitSuggestions = async (
  itemName: string,
  currentUnit: string,
  location: string
): Promise<string[]> => {
  const res = await postJson<{ suggestions: string[] }>('/api/inventory/unit-suggestions', {
    itemName,
    currentUnit,
    location,
  });
  return res.suggestions;
};

export const generateImage = async (
  prompt: string,
  aspectRatio: string,
  imageSize: string = '1K',
  model: string = 'gemini-3.1-flash-lite-image',
  baseImageFile?: File
): Promise<string> => {
  const body: Record<string, any> = { prompt, aspectRatio, imageSize, model };
  if (baseImageFile) {
    const { data, mimeType } = await fileToBase64(baseImageFile);
    body.fileData = data;
    body.mimeType = mimeType;
  }
  const res = await postJson<{ url: string }>('/api/creative/image', body);
  return res.url;
};

export const generateVideoWithVeo = async (
  imageFile: File,
  prompt: string,
  aspectRatio: '16:9' | '9:16'
): Promise<string> => {
  const { data, mimeType } = await fileToBase64(imageFile);
  const res = await postJson<{ url: string }>('/api/creative/video', {
    fileData: data,
    mimeType,
    prompt,
    aspectRatio,
  });
  return res.url;
};

export const streamChatResponse = async (
  messages: ChatMessagePayload[],
  mode: 'chat' | 'search' | 'maps',
  model: string,
  latLng: { latitude: number; longitude: number } | null,
  onDelta: (text: string) => void,
  onSources: (sources: GroundingSource[]) => void
): Promise<void> => {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, mode, model, latLng }),
  });

  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    throw new Error(errPayload?.error || `Chat request failed (${res.status}).`);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response body unavailable.');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      const event = JSON.parse(jsonStr);
      if (event.type === 'delta' && event.text) {
        onDelta(event.text);
      } else if (event.type === 'sources' && Array.isArray(event.sources)) {
        onSources(event.sources);
      } else if (event.type === 'error') {
        throw new Error(event.error || 'Chat stream error.');
      }
    }
  }
};

export const generateSpeech = async (text: string): Promise<{ data: string; mimeType: string }> => {
  return postJson('/api/tts', { text });
};

export const analyzeDocumentFile = async (
  file: File,
  task: 'summarize' | 'extract' | 'doc',
  prompt?: string
): Promise<string> => {
  const { data, mimeType } = await fileToBase64(file);
  const res = await postJson<{ text: string }>('/api/analyze/file', {
    fileData: data,
    mimeType,
    task,
    prompt,
    model: 'gemini-helium',
  });
  return res.text;
};

export const analyzeVideo = async (videoFile: File, prompt: string, model: string): Promise<string> => {
  const { data, mimeType } = await fileToBase64(videoFile);
  const res = await postJson<{ text: string }>('/api/analyze/file', {
    fileData: data,
    mimeType,
    prompt,
    model,
  });
  return res.text;
};

export const transcribeAudio = async (audioFile: File, _model?: string): Promise<string> => {
  const { data, mimeType } = await fileToBase64(audioFile);
  const res = await postJson<{ text: string }>('/api/analyze/file', {
    fileData: data,
    mimeType,
    task: 'transcribe',
  });
  return res.text;
};

export const analyzeImage = async (imageFile: File, prompt: string, model: string): Promise<string> => {
  const { data, mimeType } = await fileToBase64(imageFile);
  const res = await postJson<{ text: string }>('/api/analyze/file', {
    fileData: data,
    mimeType,
    prompt,
    model,
  });
  return res.text;
};

export const analyzeInventory = async (items: InventoryItem[], model: string): Promise<string> => {
  const res = await postJson<{ text: string }>('/api/inventory/analyze', { items, model });
  return res.text;
};

export const generateAppSummary = async (model: string): Promise<string> => {
  const res = await postJson<{ text: string }>('/api/summary', { model });
  return res.text;
};

export const startDeepResearch = async (query: string): Promise<{ interactionId: string; status: string }> => {
  return postJson('/api/research/start', { query });
};

export const pollDeepResearch = async (interactionId: string): Promise<ResearchStatus> => {
  const res = await fetch(`/api/research/${encodeURIComponent(interactionId)}`);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Research status check failed (${res.status}).`);
  }
  return payload as ResearchStatus;
};

export const smartSearchMatch = async (
  items: InventoryItem[],
  queryText: string,
  mediaFile?: File | null
): Promise<Array<{ id: string; score: number }>> => {
  const body: Record<string, any> = {
    items: items.map(({ id, name, unit, distributor, supplier, price }) => ({
      id,
      name,
      unit,
      distributor,
      supplier,
      price,
    })),
    queryText,
  };
  if (mediaFile) {
    const { data, mimeType } = await fileToBase64(mediaFile);
    body.fileData = data;
    body.mimeType = mimeType;
  }
  const res = await postJson<{ matches: Array<{ id: string; score: number }> }>('/api/search/match', body);
  return res.matches;
};