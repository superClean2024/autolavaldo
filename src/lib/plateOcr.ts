export interface PlateScanResult {
  bestPlate: string | null;
  candidates: string[];
  rawText: string;
}

const IGNORED_WORDS = new Set([
  'COLOMBIA',
  'BOGOTA',
  'MEDELLIN',
  'CALI',
  'BARRANQUILLA',
  'CARTAGENA',
  'BUCARAMANGA',
  'PEREIRA',
  'MANIZALES',
  'ARMENIA',
  'CUCUTA',
  'IBAGUE',
  'SERVICIO',
  'PUBLICO',
  'PARTICULAR',
  'ENVIGADO',
  'SABANETA',
  'ITAGUI',
  'BELLO',
  'CHIA',
  'SOACHA',
  'RIONEGRO',
  'ANTIOQUIA',
  'CUNDINAMARCA',
  'SANTANDER',
  'VALLE',
  'ATLANTICO',
]);

const DIGIT_TO_LETTER: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '5': 'S',
  '6': 'G',
  '8': 'B',
};

const LETTER_TO_DIGIT: Record<string, string> = {
  O: '0',
  Q: '0',
  D: '0',
  I: '1',
  L: '1',
  Z: '2',
  S: '5',
  G: '6',
  B: '8',
};

function toLetter(ch: string): string {
  return /[A-Z]/.test(ch) ? ch : DIGIT_TO_LETTER[ch] ?? ch;
}

function toDigit(ch: string): string {
  return /[0-9]/.test(ch) ? ch : LETTER_TO_DIGIT[ch] ?? ch;
}

/**
 * Intenta normalizar un token de 6 caracteres al formato colombiano:
 * - Automóvil / SUV: AAA123
 * - Moto: AAA12A
 */
function coerceColombianPlate(token: string): string | null {
  if (token.length !== 6) return null;
  const chars = token.split('');

  // Verificar si los primeros 3 pueden ser letras y los últimos 3 dígitos (auto/SUV)
  const carCandidate =
    toLetter(chars[0]) +
    toLetter(chars[1]) +
    toLetter(chars[2]) +
    toDigit(chars[3]) +
    toDigit(chars[4]) +
    toDigit(chars[5]);

  if (/^[A-Z]{3}[0-9]{3}$/.test(carCandidate)) {
    return carCandidate;
  }

  // Verificar si encaja en moto colombiana: AAA12A
  const motoCandidate =
    toLetter(chars[0]) +
    toLetter(chars[1]) +
    toLetter(chars[2]) +
    toDigit(chars[3]) +
    toDigit(chars[4]) +
    toLetter(chars[5]);

  if (/^[A-Z]{3}[0-9]{2}[A-Z]$/.test(motoCandidate)) {
    return motoCandidate;
  }

  return null;
}

function scorePlateCandidate(plate: string, originalRaw: string): number {
  let score = 0;
  if (/^[A-Z]{3}[0-9]{3}$/.test(plate)) score += 100; // Auto Colombia exacto
  else if (/^[A-Z]{3}[0-9]{2}[A-Z]$/.test(plate)) score += 95; // Moto Colombia exacto
  else if (/^[A-Z]{3}[0-9]{2}$/.test(plate)) score += 75; // Moto antigua 5 chars
  else if (/^[A-Z]{2,4}[0-9]{2,4}[A-Z]{0,2}$/.test(plate)) score += 60;
  else score += 20;

  // Bonificar coincidencia sin necesidad de corrección de OCR
  if (originalRaw === plate) score += 25;
  return score;
}

/**
 * Extrae y clasifica posibles placas a partir del texto devuelto por Tesseract.
 */
export function extractPlateCandidates(rawText: string): PlateScanResult {
  const upper = rawText.toUpperCase();
  const scored = new Map<string, number>();

  const addCandidate = (plate: string, rawToken: string) => {
    const clean = plate.replace(/[^A-Z0-9]/g, '');
    if (clean.length < 5 || clean.length > 7) return;
    if (IGNORED_WORDS.has(clean)) return;
    if (!/[A-Z]/.test(clean) || !/[0-9]/.test(clean)) return;
    const score = scorePlateCandidate(clean, rawToken);
    const prev = scored.get(clean) ?? -1;
    if (score > prev) scored.set(clean, score);
  };

  // 1) Probar por líneas (quitando espacios/guiones como "ABC 123" o "ABC-123")
  const lines = upper.split(/\r?\n/);
  for (const line of lines) {
    const rawTokens = line.split(/[^A-Z0-9]+/).filter(Boolean);
    const filteredTokens = rawTokens.filter((t) => !IGNORED_WORDS.has(t));

    // Tokens individuales
    for (const tok of filteredTokens) {
      if (tok.length === 6) {
        const coerced = coerceColombianPlate(tok);
        if (coerced) addCandidate(coerced, tok);
      }
      if (tok.length >= 5 && tok.length <= 7) {
        addCandidate(tok, tok);
      }
      // Ventanas deslizantes de 6 caracteres para tokens largos con ruido
      if (tok.length > 6 && tok.length <= 12) {
        for (let i = 0; i <= tok.length - 6; i++) {
          const slice = tok.slice(i, i + 6);
          const coerced = coerceColombianPlate(slice);
          if (coerced) addCandidate(coerced, slice);
        }
      }
    }

    // Pares adyacentes (ej. "ABC" + "123" o "MTO" + "45F")
    for (let i = 0; i < filteredTokens.length - 1; i++) {
      const pair = filteredTokens[i] + filteredTokens[i + 1];
      if (pair.length === 6) {
        const coerced = coerceColombianPlate(pair);
        if (coerced) addCandidate(coerced, pair);
      } else if (pair.length >= 5 && pair.length <= 7) {
        addCandidate(pair, pair);
      }
    }
  }

  const candidates = Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([plate]) => plate)
    .slice(0, 5);

  return {
    bestPlate: candidates[0] ?? null,
    candidates,
    rawText: upper.trim(),
  };
}

/**
 * Preprocesa una imagen en Canvas: redimensiona, convierte a escala de grises
 * y mejora contraste para resaltar caracteres negros sobre fondo amarillo/blanco.
 */
function preprocessImage(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  cropRect?: { x: number; y: number; w: number; h: number }
): HTMLCanvasElement {
  const sx = cropRect ? cropRect.x : 0;
  const sy = cropRect ? cropRect.y : 0;
  const sw = cropRect ? cropRect.w : srcW;
  const sh = cropRect ? cropRect.h : srcH;

  const MAX_WIDTH = 1280;
  const scale = sw > MAX_WIDTH ? MAX_WIDTH / sw : sw < 420 ? 640 / sw : 1;
  const tw = Math.max(1, Math.round(sw * scale));
  const th = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, tw, th);

  const imgData = ctx.getImageData(0, 0, tw, th);
  const d = imgData.data;

  // Calcular luminancia mínima y máxima (percentiles simples) para estirar contraste
  let sum = 0;
  const lumArr = new Uint8Array(tw * th);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    lumArr[p] = lum;
    sum += lum;
  }
  const mean = sum / Math.max(1, lumArr.length);
  // Umbral dinámico suave para resaltar letras oscuras sobre placas amarillas/blancas
  const threshold = mean * 0.72;

  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const v = lumArr[p];
    // Contraste reforzado manteniendo bordes anti-alias (mejor para Tesseract que binarización dura)
    const enhanced = Math.max(0, Math.min(255, Math.round((v - threshold) * 2.4 + 128)));
    d[i] = enhanced;
    d[i + 1] = enhanced;
    d[i + 2] = enhanced;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function loadFileAsImage(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = objectUrl;
  });
}

async function runOcrOnCanvas(
  canvas: HTMLCanvasElement,
  onProgress?: (label: string, progress: number) => void
): Promise<PlateScanResult> {
  onProgress?.('Cargando motor de lectura…', 0.1);
  const { createWorker } = await import('tesseract.js');

  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text') {
        onProgress?.('Leyendo caracteres de la placa…', 0.35 + msg.progress * 0.65);
      } else if (msg.status === 'loading language traineddata') {
        onProgress?.('Descargando modelo OCR (solo la primera vez)…', 0.15 + msg.progress * 0.2);
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ',
    });
    const { data } = await worker.recognize(canvas);
    return extractPlateCandidates(data.text);
  } finally {
    await worker.terminate();
  }
}

/**
 * Escanea una placa desde un archivo de foto (cámara nativa o galería).
 */
export async function scanPlateFromFile(
  file: File,
  onProgress?: (label: string, progress: number) => void
): Promise<{ result: PlateScanResult; previewUrl: string }> {
  onProgress?.('Procesando fotografía…', 0.05);
  const { img, objectUrl } = await loadFileAsImage(file);
  const canvas = preprocessImage(img, img.naturalWidth, img.naturalHeight);
  const result = await runOcrOnCanvas(canvas, onProgress);
  return { result, previewUrl: objectUrl };
}

/**
 * Escanea una placa directamente desde un frame de video (cámara en vivo),
 * recortando el recuadro guía central para mayor precisión.
 */
export async function scanPlateFromVideo(
  video: HTMLVideoElement,
  onProgress?: (label: string, progress: number) => void
): Promise<{ result: PlateScanResult; previewUrl: string }> {
  onProgress?.('Capturando imagen…', 0.05);
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const cropW = Math.round(vw * 0.82);
  const cropH = Math.round(vh * 0.32);
  const cropX = Math.round((vw - cropW) / 2);
  const cropY = Math.round((vh - cropH) / 2);

  // Guardar preview en color para que el usuario verifique la placa leída
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = cropW;
  previewCanvas.height = cropH;
  const pctx = previewCanvas.getContext('2d');
  pctx?.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  const previewUrl = previewCanvas.toDataURL('image/jpeg', 0.9);

  const ocrCanvas = preprocessImage(video, vw, vh, {
    x: cropX,
    y: cropY,
    w: cropW,
    h: cropH,
  });
  const result = await runOcrOnCanvas(ocrCanvas, onProgress);
  return { result, previewUrl };
}
