import { InventoryItem, ExportFormat } from '../types';
import { toCsv, toList } from '../lib/exportFormats';

export type ChatMessagePayload = {
  sender: 'user' | 'bot';
  text: string;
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
};

function resolveMimeType(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

const MAX_FILE_BYTES = 6_000_000;
const MAX_PHOTO_SIDE = 1600;

// Phone photos are far bigger than the AI needs, so they are shrunk before sending. This also turns them into JPEG.
async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error('That photo could not be opened. Please try a JPEG or PNG photo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const fileToBase64 = async (file: File): Promise<{ data: string; mimeType: string }> => {
  const isPhoto = resolveMimeType(file).startsWith('image/');
  const blob = isPhoto ? await shrinkPhoto(file) : file;
  if (blob.size > MAX_FILE_BYTES) throw new Error('That file is too big. Please use one under 6 MB.');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
    reader.readAsDataURL(blob);
  });
  if (!data) throw new Error('Could not read file contents.');
  return { data, mimeType: isPhoto ? 'image/jpeg' : resolveMimeType(file) };
};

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
  invoiceFile: File
): Promise<{
  distributorName: string;
  warning: string | null;
  items: Omit<InventoryItem, 'id' | 'parLevel' | 'previousStock' | 'distributor' | 'supplier' | 'cost'>[];
}> => {
  const { data, mimeType } = await fileToBase64(invoiceFile);
  return postJson('/api/inventory/parse', {
    mode: 'invoice',
    fileData: data,
    mimeType,
  });
};

export const processTextInventory = async (text: string, location: string): Promise<any[]> => {
  const res = await postJson<{ items: any[] }>('/api/inventory/parse', {
    mode: 'text',
    text,
    location,
  });
  return res.items;
};

export const processImageInventory = async (imageFile: File, location: string): Promise<any[]> => {
  const { data, mimeType } = await fileToBase64(imageFile);
  const res = await postJson<{ items: any[] }>('/api/inventory/parse', {
    mode: 'image',
    fileData: data,
    mimeType,
    location,
  });
  return res.items;
};

export const formatInventoryForExport = async (
  items: InventoryItem[],
  format: ExportFormat
): Promise<string> => {
  if (format === ExportFormat.JSON) {
    return JSON.stringify(items, null, 2);
  }
  return format === ExportFormat.CSV ? toCsv(items) : toList(items);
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

export const askAssistant = async (messages: ChatMessagePayload[]): Promise<string> => {
  const res = await postJson<{ text: string }>('/api/chat', { messages });
  return res.text;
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
  });
  return res.text;
};

export const transcribeAudio = async (audioFile: File): Promise<string> => {
  const { data, mimeType } = await fileToBase64(audioFile);
  const res = await postJson<{ text: string }>('/api/analyze/file', {
    fileData: data,
    mimeType,
    task: 'transcribe',
  });
  return res.text;
};

export const analyzeImage = async (imageFile: File, prompt: string): Promise<string> => {
  const { data, mimeType } = await fileToBase64(imageFile);
  const res = await postJson<{ text: string }>('/api/analyze/file', {
    fileData: data,
    mimeType,
    prompt,
  });
  return res.text;
};

export const analyzeInventory = async (items: InventoryItem[]): Promise<string> => {
  const res = await postJson<{ text: string }>('/api/inventory/analyze', { items });
  return res.text;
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