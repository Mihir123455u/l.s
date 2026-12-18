import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const BEAM_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    beams: {
      type: 'array',
      description: 'List of continuous or single-span RCC beam lines extracted from the uploaded file.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Beam line or grid mark, e.g., B1 (B1-B1G) [H], B10 (B10-B10C) [V]' },
          floorLabel: { type: 'string', description: 'Direction & Floor name, e.g., Horizontal Grid or Vertical Grid' },
          widthMm: { type: 'number', description: 'Beam breadth b in mm (e.g., 230, 300).' },
          depthMm: { type: 'number', description: 'Beam overall depth D in mm (e.g., 450, 600).' },
          clearCoverMm: { type: 'number', description: 'Clear concrete cover in mm (default 25).' },
          concreteGrade: { type: 'string', description: 'One of: M20, M25, M30, M35, M40' },
          steelGrade: { type: 'string', description: 'One of: Fe415, Fe500, Fe550' },
          bottomDetailMode: { type: 'string', description: 'Either curtailed or cranked' },
          columns: {
            type: 'array',
            description: 'ALL ordered columns/supports along this entire beam line from start to end (must never omit intermediate columns; length = spans.length + 1).',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                widthMm: { type: 'number' },
              },
              required: ['name', 'widthMm'],
            },
          },
          spans: {
            type: 'array',
            description: 'ALL ordered continuous spans between consecutive columns along this beam line.',
            items: {
              type: 'object',
              properties: {
                spanName: { type: 'string', description: 'Individual span mark, e.g., B1, B1A, B1B, B2, B2C' },
                clearSpanMm: { type: 'number' },
                topThroughCount: { type: 'integer' },
                topThroughDia: { type: 'integer' },
                topExtraLeftCount: { type: 'integer' },
                topExtraLeftDia: { type: 'integer' },
                topExtraRightCount: { type: 'integer' },
                topExtraRightDia: { type: 'integer' },
                bottomThroughCount: { type: 'integer' },
                bottomThroughDia: { type: 'integer' },
                bottomExtraCount: { type: 'integer' },
                bottomExtraDia: { type: 'integer' },
                stirrupDia: { type: 'integer' },
                stirrupLegs: { type: 'integer' },
                stirrupEndSpacingMm: { type: 'integer' },
                stirrupMidSpacingMm: { type: 'integer' },
              },
              required: ['clearSpanMm', 'topThroughCount', 'topThroughDia', 'bottomThroughCount', 'bottomThroughDia'],
            },
          },
        },
        required: ['id', 'widthMm', 'depthMm', 'columns', 'spans'],
      },
    },
    notes: {
      type: 'string',
      description: 'Brief summary of detected horizontal + vertical grid lines, total columns, unit conversions, and defaults.',
    },
  },
  required: ['beams'],
};

const SYSTEM_PROMPT = `You are a senior structural civil engineer specializing in RCC building beam grids, continuous beam Longitudinal Sections (L.S.), and IS 456:2000 detailing.
Extract EVERY SINGLE horizontal AND vertical RCC beam line from the provided file (floor plan image, CAD screenshot, PDF drawing, beam schedule table, DXF text, or spreadsheet).

CRITICAL RULES:
1. EXTRACT 100% OF ALL BEAMS — NEVER SAMPLE OR STOP AFTER 2–4 BEAMS:
   - Return the COMPLETE list of EVERY beam line in the entire drawing (typically 10–30+ lines on a full floor plan). Never truncate or omit repetitive bays/lines.
   - First scan top-to-bottom across ALL HORIZONTAL beam grid lines (including main blue beams AND secondary green/partition beams).
   - Next scan left-to-right across ALL VERTICAL beam grid lines (including every vertical blue main beam line and vertical secondary beam line, plus any wing/extension horizontal & vertical beams).
   - Mark floorLabel as "Horizontal Grid" or "Vertical Grid" (and include [H] or [V] in id when helpful).
2. INCLUDE EVERY SINGLE COLUMN ON EVERY BEAM LINE — NEVER SKIP INTERMEDIATE COLUMNS:
   - Count EVERY blue column block / grid intersection from the very first column to the very last column along each beam line.
   - If a continuous horizontal beam passes across 8 blue columns, it MUST have ALL 8 columns in "columns" (C1..C8) and ALL 7 bays in "spans" (columns.length === spans.length + 1).
   - If a vertical beam passes across 5 blue columns, it MUST have ALL 5 columns and ALL 4 bays.
3. NAMING & UNITS:
   - Preserve exact span names when visible (e.g., B1, B1A, B1B... or B2, B2C...). Group collinear continuous spans into one multi-span beam line entry.
   - Convert all spans to mm (meters * 1000, feet-inches * 304.8/25.4). If bay dimensions are absent/illegible in a plan screenshot, estimate realistic bay spans rounded to 25 mm (3500–4500 mm) and mention that in "notes".
4. SCHEDULE / L-SECTION NOTATION:
   - Parse "2-16Ø + 2-12Ø" or "3-16#" / "2-16#" as through=3-16, extra=2-16.
   - Parse stirrups "2L-8Ø@100/175" or "8#,125" (end L/4 zone) + "REST 8#,150" (mid zone) as legs=2, dia=8, endSpacing=125, midSpacing=150.
5. Defaults when unspecified: widthMm=230, depthMm=450, clearCoverMm=25, concreteGrade="M25", steelGrade="Fe500", column widthMm=300, topThrough=2-16, topExtra=2-16, bottomThrough=3-16, bottomExtra=2-12, stirrups=2L-8@125/150.`;

type InputBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

interface ParseRequestBody {
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  textContent?: string;
}

let hydrogenDailyExhaustedUntil = 0;

function getErrorInfo(err: unknown): { status: number; message: string; isDailyQuota: boolean } {
  if (typeof err === 'object' && err !== null) {
    const anyErr = err as { status?: number; message?: string };
    const status = typeof anyErr.status === 'number' ? anyErr.status : 500;
    const rawMsg = typeof anyErr.message === 'string' ? anyErr.message : 'Upstream API error';
    const cleanMsg = rawMsg.replace(/^\d{3}\s*/, '').trim();
    const lower = cleanMsg.toLowerCase();
    const isDailyQuota =
      status === 429 && (lower.includes('per day') || lower.includes('daily') || lower.includes('limit: 20'));
    return { status, message: cleanMsg || 'Upstream API error', isDailyQuota };
  }
  return { status: 500, message: 'Failed to parse beam file', isDailyQuota: false };
}

function isTransientDemandError(status: number, message: string, isDailyQuota: boolean): boolean {
  if (isDailyQuota) return false;
  if (status === 429 || status === 502 || status === 503 || status === 504) return true;
  const lower = message.toLowerCase();
  return lower.includes('high demand') || lower.includes('unavailable') || lower.includes('temporarily');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tryModel(model: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen', inputBlocks: InputBlock[]) {
  const payload: {
    model: string;
    system_instruction: string;
    input: InputBlock[];
    store: boolean;
    generation_config?: { max_output_tokens?: number; thinking_level?: 'low' };
    response_format: {
      type: 'text';
      mime_type: 'application/json';
      schema: typeof BEAM_EXTRACTION_SCHEMA;
    };
  } = {
    model,
    system_instruction: SYSTEM_PROMPT,
    input: inputBlocks,
    store: false,
    generation_config: {
      max_output_tokens: 32768,
      ...(model === 'gemini-4-hydrogen' ? { thinking_level: 'low' as const } : {}),
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: BEAM_EXTRACTION_SCHEMA,
    },
  };

  const interaction = await ai.interactions.create(payload);
  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw Object.assign(new Error('Empty model response received.'), { status: 502 });
  }
  return JSON.parse(rawText) as { beams?: unknown[]; notes?: string };
}

async function runBeamExtraction(inputBlocks: InputBlock[]) {
  const models: Array<'gemini-3.5-flash-lite' | 'gemini-4-hydrogen'> =
    Date.now() < hydrogenDailyExhaustedUntil
      ? ['gemini-3.5-flash-lite']
      : ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

  let lastError: { status: number; message: string } = { status: 500, message: 'Extraction failed' };

  // Up to 3 rounds across available models with exponential backoff on 503/high-demand spikes
  const backoffMs = [1200, 2600, 4500];

  for (let round = 0; round < backoffMs.length; round++) {
    for (const model of models) {
      if (model === 'gemini-4-hydrogen' && Date.now() < hydrogenDailyExhaustedUntil) {
        continue;
      }
      try {
        return await tryModel(model, inputBlocks);
      } catch (err: unknown) {
        const info = getErrorInfo(err);
        lastError = { status: info.status, message: info.message };
        console.warn(`Beam extraction attempt (${model}, round ${round + 1}): [${info.status}] ${info.message}`);

        if (model === 'gemini-4-hydrogen' && info.isDailyQuota) {
          hydrogenDailyExhaustedUntil = Date.now() + 30 * 60 * 1000; // skip for 30 min
          continue;
        }

        if (!isTransientDemandError(info.status, info.message, info.isDailyQuota)) {
          // Non-transient error (e.g. 400 invalid argument / 403 invalid key) -> fail fast
          if (info.status === 400 || info.status === 401 || info.status === 403) {
            throw Object.assign(new Error(info.message), { status: info.status });
          }
        }
      }
    }

    if (round < backoffMs.length - 1) {
      const jitter = Math.floor(Math.random() * 400);
      await sleep(backoffMs[round] + jitter);
    }
  }

  throw Object.assign(new Error(lastError.message), { status: lastError.status });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-beam-file', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured in the server environment. Please check Settings > Secrets.',
        });
        return;
      }

      const body = (req.body ?? {}) as ParseRequestBody;
      const { fileName = 'uploaded_file', mimeType = '', base64Data, textContent } = body;

      if (!base64Data && !textContent) {
        res.status(400).json({ error: 'No file content provided for parsing.' });
        return;
      }

      const inputBlocks: InputBlock[] = [];

      if (base64Data && mimeType.startsWith('image/')) {
        inputBlocks.push({
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        });
        inputBlocks.push({
          type: 'text',
          text: `Extract all continuous RCC beam grid lines, blue/support columns along each line, spans, and bar schedules from this uploaded drawing/image (${fileName}).`,
        });
      } else if (base64Data && mimeType === 'application/pdf') {
        inputBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: base64Data,
        });
        inputBlocks.push({
          type: 'text',
          text: `Extract all continuous RCC beam grid lines, columns, spans, and bar schedules from this uploaded PDF (${fileName}).`,
        });
      } else if (textContent) {
        inputBlocks.push({
          type: 'text',
          text: `File Name: ${fileName}\n\nExtracted File Content:\n${textContent.slice(0, 80000)}\n\nExtract all continuous RCC beam lines, columns, spans, and bar schedules into structured JSON.`,
        });
      } else {
        res.status(400).json({ error: `Unsupported file type: ${mimeType || fileName}` });
        return;
      }

      const parsed = await runBeamExtraction(inputBlocks);
      res.json({
        beams: Array.isArray(parsed.beams) ? parsed.beams : [],
        notes: parsed.notes ?? '',
      });
    } catch (err: unknown) {
      const info = getErrorInfo(err);
      console.error(`Parse beam file failed: [${info.status}] ${info.message}`);
      res.status(info.status >= 400 && info.status < 600 ? info.status : 500).json({
        error: info.message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BeamLS Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
