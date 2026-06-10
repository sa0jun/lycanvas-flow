import type { ApiSettings, StoryboardFrame } from './types';

export function createId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (source.startsWith('http://') || source.startsWith('https://')) {
      image.crossOrigin = 'anonymous';
    }
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片加载失败'));
    image.src = source;
  });
}

export async function detectAspectRatio(source: string): Promise<string> {
  const image = await loadImage(source);
  return reduceRatio(image.naturalWidth, image.naturalHeight);
}

export function reduceRatio(width: number, height: number): string {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const gcdValue = gcd(safeWidth, safeHeight);
  return `${Math.round(safeWidth / gcdValue)}:${Math.round(safeHeight / gcdValue)}`;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

export function parseSize(size: string): { width: number; height: number } {
  const [widthText, heightText] = size.split('x');
  const width = Number.parseInt(widthText, 10);
  const height = Number.parseInt(heightText, 10);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1024, height: 1024 };
  }
  return { width, height };
}

export function parseRatio(ratio: string): number {
  const [widthText, heightText] = ratio.split(':');
  const width = Number(widthText);
  const height = Number(heightText);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1;
  }
  return width / height;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function colorFromHash(seed: string, offset: number): string {
  const hash = hashString(`${seed}-${offset}`);
  const hue = hash % 360;
  const saturation = 38 + ((hash >> 8) % 26);
  const lightness = 44 + ((hash >> 16) % 18);
  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

function drawWrappedText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const normalized = text.trim() || '未填写描述';
  const words = normalized.includes(' ')
    ? normalized.split(/\s+/)
    : Array.from(normalized);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line}${normalized.includes(' ') ? ' ' : ''}${word}` : word;
    if (context.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
      continue;
    }
    lines.push(line);
    line = word;
    if (lines.length >= maxLines) {
      break;
    }
  }

  if (line && lines.length < maxLines) {
    lines.push(line);
  }

  for (let index = 0; index < lines.length; index += 1) {
    const suffix = index === maxLines - 1 && words.length > lines.join('').length ? '...' : '';
    context.fillText(`${lines[index]}${suffix}`, x, y + index * lineHeight);
  }

  return lines.length * lineHeight;
}

function drawGridTexture(context: CanvasRenderingContext2D, width: number, height: number): void {
  context.save();
  context.globalAlpha = 0.18;
  context.strokeStyle = '#ffffff';
  context.lineWidth = 1;
  const step = Math.max(28, Math.round(Math.min(width, height) / 22));
  for (let x = 0; x <= width; x += step) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = 0; y <= height; y += step) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.restore();
}

async function drawReferenceStrip(
  context: CanvasRenderingContext2D,
  references: string[],
  width: number,
  height: number
): Promise<void> {
  if (references.length === 0) {
    return;
  }

  const stripHeight = Math.round(height * 0.18);
  const gap = Math.round(width * 0.015);
  const thumbSize = stripHeight - gap * 2;
  const startY = height - stripHeight + gap;

  context.save();
  context.fillStyle = 'rgba(0, 0, 0, 0.28)';
  context.fillRect(0, height - stripHeight, width, stripHeight);
  context.fillStyle = '#ffffff';
  context.font = `${Math.max(18, Math.round(width * 0.018))}px system-ui, sans-serif`;
  context.fillText('参考图', gap, height - stripHeight + Math.round(gap * 1.6));

  for (let index = 0; index < Math.min(references.length, 5); index += 1) {
    try {
      const image = await loadImage(references[index]);
      const x = gap + index * (thumbSize + gap);
      context.save();
      context.beginPath();
      context.roundRect(x, startY, thumbSize, thumbSize, 18);
      context.clip();
      coverImage(context, image, x, startY, thumbSize, thumbSize);
      context.restore();
      context.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      context.lineWidth = 3;
      context.strokeRect(x, startY, thumbSize, thumbSize);
    } catch {
      // Ignore unreadable reference images; generated output should still be useful.
    }
  }
  context.restore();
}

export async function generateLocalAiImage(options: {
  prompt: string;
  model: string;
  size: string;
  references: string[];
  aspectRatio?: string;
}): Promise<string> {
  const parsedSize = parseSize(options.size);
  const ratio =
    options.aspectRatio && options.aspectRatio !== 'auto'
      ? parseRatio(options.aspectRatio)
      : parsedSize.width / parsedSize.height;
  const canvas = document.createElement('canvas');
  canvas.width = ratio >= 1 ? 1280 : Math.max(768, Math.round(1280 * ratio));
  canvas.height = ratio >= 1 ? Math.max(768, Math.round(1280 / ratio)) : 1280;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('无法创建图片画布');
  }

  const promptSeed = `${options.model}-${options.prompt}-${options.references.length}`;
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, colorFromHash(promptSeed, 1));
  gradient.addColorStop(0.55, colorFromHash(promptSeed, 2));
  gradient.addColorStop(1, colorFromHash(promptSeed, 3));
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  drawGridTexture(context, canvas.width, canvas.height);

  context.save();
  context.globalAlpha = 0.28;
  context.fillStyle = '#ffffff';
  for (let index = 0; index < 18; index += 1) {
    const hash = hashString(`${promptSeed}-shape-${index}`);
    const radius = 28 + (hash % 120);
    const x = (hashString(`${hash}-x`) % canvas.width) - radius / 2;
    const y = (hashString(`${hash}-y`) % canvas.height) - radius / 2;
    context.beginPath();
    context.roundRect(x, y, radius * 1.8, radius, radius / 2);
    context.fill();
  }
  context.restore();

  const inset = Math.round(Math.min(canvas.width, canvas.height) * 0.08);
  context.fillStyle = 'rgba(8, 13, 24, 0.58)';
  context.beginPath();
  context.roundRect(inset, inset, canvas.width - inset * 2, canvas.height - inset * 2, 30);
  context.fill();

  context.fillStyle = '#ffffff';
  context.textBaseline = 'top';
  context.font = `700 ${Math.max(34, Math.round(canvas.width * 0.048))}px system-ui, sans-serif`;
  context.fillText(options.model, inset + 34, inset + 34);
  context.font = `500 ${Math.max(28, Math.round(canvas.width * 0.032))}px system-ui, sans-serif`;
  drawWrappedText(
    context,
    options.prompt || '本地模拟生成图像',
    inset + 34,
    inset + 100,
    canvas.width - inset * 2 - 68,
    Math.max(36, Math.round(canvas.width * 0.04)),
    5
  );

  await drawReferenceStrip(context, options.references, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

export async function callGptCompatibleImageApi(options: {
  settings: ApiSettings;
  prompt: string;
  size: string;
  references: string[];
}): Promise<string> {
  const baseUrl = options.settings.gptImageBaseUrl.trim().replace(/\/+$/, '');
  const apiKey = options.settings.gptImageApiKey.trim();
  const model = options.settings.gptImageModel.trim() || 'gpt-image-2';
  if (!baseUrl || !apiKey) {
    throw new Error('缺少 GPT Image 2 Base URL 或 API Key');
  }

  const endpoint = options.references.length > 0
    ? `${baseUrl}/v1/images/edits`
    : `${baseUrl}/v1/images/generations`;
  const headers: HeadersInit = {
    Authorization: `Bearer ${apiKey}`,
  };
  let body: BodyInit;

  if (options.references.length > 0) {
    const form = new FormData();
    form.append('model', model);
    form.append('prompt', options.prompt);
    form.append('size', options.size);
    for (let index = 0; index < options.references.length; index += 1) {
      const blob = await sourceToBlob(options.references[index]);
      form.append('image', blob, `reference-${index + 1}.png`);
    }
    body = form;
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({
      model,
      prompt: options.prompt,
      size: options.size,
    });
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body,
  });
  if (!response.ok) {
    throw new Error(`API 请求失败：${response.status} ${await response.text()}`);
  }

  const payload = await response.json() as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = payload.data?.[0];
  if (!first) {
    throw new Error('API 没有返回图片结果');
  }
  if (first.b64_json) {
    return `data:image/png;base64,${first.b64_json}`;
  }
  if (first.url) {
    return first.url;
  }
  throw new Error('API 返回格式缺少 b64_json 或 url');
}

export async function sourceToBlob(source: string): Promise<Blob> {
  const response = await fetch(source);
  if (!response.ok) {
    throw new Error(`无法读取图片数据：${response.status}`);
  }
  return await response.blob();
}

export async function cropImageToRatio(source: string, ratioText: string): Promise<string> {
  const image = await loadImage(source);
  const targetRatio = parseRatio(ratioText);
  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  let sourceX = 0;
  let sourceY = 0;

  const currentRatio = sourceWidth / sourceHeight;
  if (currentRatio > targetRatio) {
    sourceWidth = Math.round(sourceHeight * targetRatio);
    sourceX = Math.round((image.naturalWidth - sourceWidth) / 2);
  } else {
    sourceHeight = Math.round(sourceWidth / targetRatio);
    sourceY = Math.round((image.naturalHeight - sourceHeight) / 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = sourceWidth;
  canvas.height = sourceHeight;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('无法创建裁剪画布');
  }
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, sourceWidth, sourceHeight);
  return canvas.toDataURL('image/png');
}

export async function annotateImage(source: string, text: string): Promise<string> {
  const image = await loadImage(source);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('无法创建标注画布');
  }
  context.drawImage(image, 0, 0);

  const fontSize = Math.max(28, Math.round(canvas.width * 0.045));
  const padding = Math.round(fontSize * 0.7);
  const label = text.trim() || '标注';
  context.font = `700 ${fontSize}px system-ui, sans-serif`;
  const metrics = context.measureText(label);
  const boxWidth = Math.min(canvas.width - padding * 2, metrics.width + padding * 2);
  const boxHeight = fontSize + padding * 1.4;
  const x = Math.round((canvas.width - boxWidth) / 2);
  const y = canvas.height - boxHeight - padding;
  context.fillStyle = 'rgba(0, 0, 0, 0.58)';
  context.beginPath();
  context.roundRect(x, y, boxWidth, boxHeight, 18);
  context.fill();
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, canvas.width / 2, y + boxHeight / 2, boxWidth - padding);
  return canvas.toDataURL('image/png');
}

function coverImage(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number
): void {
  const sourceRatio = image.naturalWidth / image.naturalHeight;
  const targetRatio = width / height;
  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  let sourceX = 0;
  let sourceY = 0;
  if (sourceRatio > targetRatio) {
    sourceWidth = Math.round(sourceHeight * targetRatio);
    sourceX = Math.round((image.naturalWidth - sourceWidth) / 2);
  } else {
    sourceHeight = Math.round(sourceWidth / targetRatio);
    sourceY = Math.round((image.naturalHeight - sourceHeight) / 2);
  }
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
}

export async function splitImage(source: string, rows: number, cols: number): Promise<StoryboardFrame[]> {
  const image = await loadImage(source);
  const safeRows = Math.max(1, Math.min(9, Math.floor(rows)));
  const safeCols = Math.max(1, Math.min(9, Math.floor(cols)));
  const frameWidth = Math.floor(image.naturalWidth / safeCols);
  const frameHeight = Math.floor(image.naturalHeight / safeRows);
  const frames: StoryboardFrame[] = [];

  for (let row = 0; row < safeRows; row += 1) {
    for (let col = 0; col < safeCols; col += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = frameWidth;
      canvas.height = frameHeight;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('无法创建切割画布');
      }
      context.drawImage(
        image,
        col * frameWidth,
        row * frameHeight,
        frameWidth,
        frameHeight,
        0,
        0,
        frameWidth,
        frameHeight
      );
      frames.push({
        id: createId('frame'),
        imageUrl: canvas.toDataURL('image/png'),
        note: '',
      });
    }
  }

  return frames;
}

export async function generateStoryboardImage(options: {
  rows: number;
  cols: number;
  prompts: string[];
  references: string[];
  keepStyle: boolean;
  noText: boolean;
  autoFill: boolean;
  cellRatio: string;
}): Promise<string> {
  const rows = Math.max(1, Math.min(9, Math.floor(options.rows)));
  const cols = Math.max(1, Math.min(9, Math.floor(options.cols)));
  const cellRatio = parseRatio(options.cellRatio);
  const cellWidth = 420;
  const cellHeight = Math.round(cellWidth / cellRatio);
  const gap = 18;
  const padding = 28;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellWidth + (cols - 1) * gap + padding * 2;
  canvas.height = rows * cellHeight + (rows - 1) * gap + padding * 2;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('无法创建分镜画布');
  }

  context.fillStyle = '#f8fafc';
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (let index = 0; index < rows * cols; index += 1) {
    const row = Math.floor(index / cols);
    const col = index % cols;
    const x = padding + col * (cellWidth + gap);
    const y = padding + row * (cellHeight + gap);
    const prompt = options.prompts[index]?.trim()
      || (options.autoFill ? `自动推测镜头 ${index + 1}` : `分镜 ${index + 1}`);
    const seed = `${prompt}-${index}-${options.keepStyle ? 'style' : 'free'}`;
    const gradient = context.createLinearGradient(x, y, x + cellWidth, y + cellHeight);
    gradient.addColorStop(0, colorFromHash(seed, 1));
    gradient.addColorStop(1, colorFromHash(seed, 2));
    context.fillStyle = gradient;
    context.fillRect(x, y, cellWidth, cellHeight);
    context.strokeStyle = '#111827';
    context.lineWidth = 5;
    context.strokeRect(x, y, cellWidth, cellHeight);

    context.save();
    context.globalAlpha = 0.18;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(x + cellWidth * 0.72, y + cellHeight * 0.32, Math.min(cellWidth, cellHeight) * 0.22, 0, Math.PI * 2);
    context.fill();
    context.restore();

    context.fillStyle = 'rgba(15, 23, 42, 0.68)';
    context.fillRect(x, y + cellHeight - 112, cellWidth, 112);
    context.fillStyle = '#ffffff';
    context.font = '700 28px system-ui, sans-serif';
    context.textBaseline = 'top';
    context.fillText(`分镜 ${index + 1}`, x + 20, y + cellHeight - 96);
    context.font = '500 23px system-ui, sans-serif';
    drawWrappedText(context, prompt, x + 20, y + cellHeight - 58, cellWidth - 40, 28, 2);

    if (options.noText) {
      context.fillStyle = 'rgba(255, 255, 255, 0.82)';
      context.font = '600 18px system-ui, sans-serif';
      context.fillText('无文字画面', x + cellWidth - 112, y + 18);
    }
  }

  if (options.references.length > 0) {
    await drawReferenceStrip(context, options.references, canvas.width, canvas.height);
  }

  return canvas.toDataURL('image/png');
}

export async function mergeStoryboardFrames(options: {
  frames: StoryboardFrame[];
  rows: number;
  cols: number;
  showIndex: boolean;
  showNotes: boolean;
}): Promise<string> {
  const rows = Math.max(1, options.rows);
  const cols = Math.max(1, options.cols);
  const cellWidth = 420;
  const cellHeight = 260;
  const noteHeight = options.showNotes ? 82 : 0;
  const gap = 18;
  const padding = 28;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellWidth + (cols - 1) * gap + padding * 2;
  canvas.height = rows * (cellHeight + noteHeight) + (rows - 1) * gap + padding * 2;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('无法创建合并画布');
  }
  context.fillStyle = '#f8fafc';
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (let index = 0; index < rows * cols; index += 1) {
    const frame = options.frames[index];
    const row = Math.floor(index / cols);
    const col = index % cols;
    const x = padding + col * (cellWidth + gap);
    const y = padding + row * (cellHeight + noteHeight + gap);
    context.fillStyle = '#e5e7eb';
    context.fillRect(x, y, cellWidth, cellHeight);

    if (frame?.imageUrl) {
      try {
        const image = await loadImage(frame.imageUrl);
        coverImage(context, image, x, y, cellWidth, cellHeight);
      } catch {
        context.fillStyle = '#cbd5e1';
        context.fillRect(x, y, cellWidth, cellHeight);
      }
    }

    context.strokeStyle = '#0f172a';
    context.lineWidth = 4;
    context.strokeRect(x, y, cellWidth, cellHeight);

    if (options.showIndex) {
      context.fillStyle = 'rgba(15, 23, 42, 0.76)';
      context.beginPath();
      context.roundRect(x + 14, y + 14, 64, 42, 14);
      context.fill();
      context.fillStyle = '#ffffff';
      context.font = '700 24px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(index + 1), x + 46, y + 35);
      context.textAlign = 'start';
      context.textBaseline = 'alphabetic';
    }

    if (options.showNotes && noteHeight > 0) {
      context.fillStyle = '#ffffff';
      context.fillRect(x, y + cellHeight, cellWidth, noteHeight);
      context.fillStyle = '#111827';
      context.font = '500 22px system-ui, sans-serif';
      context.textBaseline = 'top';
      drawWrappedText(context, frame?.note || '', x + 16, y + cellHeight + 16, cellWidth - 32, 28, 2);
    }
  }

  return canvas.toDataURL('image/png');
}

export function downloadUrl(source: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = source;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  downloadUrl(url, fileName);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
