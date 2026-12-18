import * as XLSX from 'xlsx';
import { parseDxfBeamGrid } from './dxfGridParser';
import type {
  BeamSpanSpec,
  BeamSpec,
  BottomDetailMode,
  ConcreteGrade,
  SteelGrade,
  SupportColumnSpec,
} from '../types/beam';

export interface ParseResult {
  beams: BeamSpec[];
  notes: string;
  sourceMethod: 'direct' | 'ai_extraction';
}

function normalizeConcrete(val: unknown): ConcreteGrade {
  const s = String(val ?? 'M25').toUpperCase().trim();
  if (s === 'M20' || s === 'M25' || s === 'M30' || s === 'M35' || s === 'M40') return s;
  if (s.includes('20')) return 'M20';
  if (s.includes('30')) return 'M30';
  if (s.includes('35')) return 'M35';
  if (s.includes('40')) return 'M40';
  return 'M25';
}

function normalizeSteel(val: unknown): SteelGrade {
  const s = String(val ?? 'Fe500').toUpperCase().trim();
  if (s.includes('415')) return 'Fe415';
  if (s.includes('550')) return 'Fe550';
  return 'Fe500';
}

function normalizeBottomMode(val: unknown): BottomDetailMode {
  const s = String(val ?? 'curtailed').toLowerCase().trim();
  if (s.includes('crank') || s.includes('bent')) return 'cranked';
  return 'curtailed';
}

function parseBarNotation(raw: unknown, fallbackCount = 0, fallbackDia = 16): { count: number; dia: number } {
  if (typeof raw === 'number' && raw > 0) return { count: raw, dia: fallbackDia };
  const s = String(raw ?? '').trim();
  if (!s || s === '-' || s.toLowerCase() === 'nil' || s === '0') return { count: 0, dia: fallbackDia };
  const match = s.match(/(\d+)\s*[-xX*#TØødia]*\s*(\d+)\s*#?/);
  if (match) {
    return {
      count: Math.max(0, parseInt(match[1], 10)),
      dia: Math.max(6, parseInt(match[2], 10)),
    };
  }
  return { count: fallbackCount, dia: fallbackDia };
}

function parseStirrupNotation(raw: unknown): { legs: number; dia: number; endSpacing: number; midSpacing: number } {
  const s = String(raw ?? '').trim();
  const legsMatch = s.match(/(\d+)\s*[lL]/);
  const legs = legsMatch ? parseInt(legsMatch[1], 10) : 2;

  // Handle Indian CAD format like "8#,125" or "8#,125 / 8#,150"
  const hashMatches = [...s.matchAll(/(\d+)\s*#\s*[,@/:\s-]+\s*(\d+)/g)];
  if (hashMatches.length > 0) {
    const dia = parseInt(hashMatches[0][1], 10) || 8;
    const endSpacing = parseInt(hashMatches[0][2], 10) || 125;
    const midSpacing =
      hashMatches.length > 1
        ? parseInt(hashMatches[1][2], 10) || Math.max(endSpacing, 150)
        : Math.max(endSpacing, 150);
    return { legs, dia, endSpacing, midSpacing };
  }

  const diaMatch = s.match(/(\d+)\s*[@#]/);
  const dia = diaMatch ? parseInt(diaMatch[1], 10) : 8;
  const afterSep = s.includes('@') ? s.split('@')[1] : s.split(',')[1];
  const spacings = afterSep?.match(/\d+/g);
  const endSpacing = spacings && spacings[0] ? parseInt(spacings[0], 10) : 100;
  const midSpacing = spacings && spacings[1] ? parseInt(spacings[1], 10) : Math.max(endSpacing, 175);
  return { legs, dia, endSpacing, midSpacing };
}

function normalizeSpan(raw: Record<string, unknown>): BeamSpanSpec {
  const num = (k: string, def: number) => {
    const v = Number(raw[k]);
    return Number.isFinite(v) && v > 0 ? v : def;
  };
  const int = (k: string, def: number) => {
    const v = Number(raw[k]);
    return Number.isFinite(v) && v >= 0 ? Math.round(v) : def;
  };

  return {
    spanName: raw.spanName ? String(raw.spanName).trim() : undefined,
    clearSpanMm: Math.max(600, Math.round(num('clearSpanMm', 4200))),
    topThroughCount: Math.max(2, int('topThroughCount', 2)),
    topThroughDia: Math.max(8, int('topThroughDia', 16)),
    topExtraLeftCount: int('topExtraLeftCount', 2),
    topExtraLeftDia: Math.max(8, int('topExtraLeftDia', 16)),
    topExtraRightCount: int('topExtraRightCount', 2),
    topExtraRightDia: Math.max(8, int('topExtraRightDia', 16)),
    bottomThroughCount: Math.max(2, int('bottomThroughCount', 3)),
    bottomThroughDia: Math.max(8, int('bottomThroughDia', 16)),
    bottomExtraCount: int('bottomExtraCount', 2),
    bottomExtraDia: Math.max(8, int('bottomExtraDia', 12)),
    stirrupDia: Math.max(6, int('stirrupDia', 8)),
    stirrupLegs: Math.max(2, int('stirrupLegs', 2)),
    stirrupEndSpacingMm: Math.max(50, Math.round(num('stirrupEndSpacingMm', 100))),
    stirrupMidSpacingMm: Math.max(75, Math.round(num('stirrupMidSpacingMm', 175))),
  };
}

export function normalizeRawBeam(raw: Record<string, unknown>, idx: number): BeamSpec {
  const num = (k: string, def: number) => {
    const v = Number(raw[k]);
    return Number.isFinite(v) && v > 0 ? v : def;
  };

  // Multi-span vs single-span normalization
  const rawSpans = Array.isArray(raw.spans)
    ? (raw.spans.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null))
    : [raw];
  const spans = (rawSpans.length > 0 ? rawSpans : [raw]).map(normalizeSpan);

  const rawCols = Array.isArray(raw.columns)
    ? raw.columns.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
    : [];

  const columns: SupportColumnSpec[] = [];
  for (let i = 0; i <= spans.length; i++) {
    const rc = rawCols[i];
    if (rc) {
      columns.push({
        name: String(rc.name || `C${i + 1}`).trim(),
        widthMm: Math.max(150, Math.round(Number(rc.widthMm) || 300)),
      });
    } else if (i === 0 && raw.leftSupportWidthMm) {
      columns.push({
        name: String(raw.leftSupportName || 'C1').trim(),
        widthMm: Math.max(150, Math.round(Number(raw.leftSupportWidthMm) || 300)),
      });
    } else if (i === spans.length && raw.rightSupportWidthMm) {
      columns.push({
        name: String(raw.rightSupportName || `C${i + 1}`).trim(),
        widthMm: Math.max(150, Math.round(Number(raw.rightSupportWidthMm) || 300)),
      });
    } else {
      columns.push({
        name: `C${i + 1}`,
        widthMm: 300,
      });
    }
  }

  // Ensure column names within a beam line are unique (e.g. avoid duplicate C1)
  const seenColNames = new Set<string>();
  for (let i = 0; i < columns.length; i++) {
    let candidate = columns[i].name;
    if (seenColNames.has(candidate)) {
      candidate = `C${i + 1}`;
      while (seenColNames.has(candidate)) {
        candidate = `${candidate}_${i + 1}`;
      }
      columns[i] = { ...columns[i], name: candidate };
    }
    seenColNames.add(candidate);
  }

  return {
    id: String(raw.id || `GRID-${idx + 1}`).trim(),
    floorLabel: String(raw.floorLabel || 'Typical Floor').trim(),
    widthMm: Math.max(150, Math.round(num('widthMm', 230))),
    depthMm: Math.max(200, Math.round(num('depthMm', 450))),
    clearCoverMm: Math.max(15, Math.round(num('clearCoverMm', 25))),
    concreteGrade: normalizeConcrete(raw.concreteGrade),
    steelGrade: normalizeSteel(raw.steelGrade),
    bottomDetailMode: normalizeBottomMode(raw.bottomDetailMode),
    topCurtailRatio: Number(raw.topCurtailRatio) > 0 ? Number(raw.topCurtailRatio) : 0.25,
    bottomCurtailRatio: Number(raw.bottomCurtailRatio) > 0 ? Number(raw.bottomCurtailRatio) : 0.125,
    columns,
    spans,
  };
}

function tryDeterministicTableParse(rows: Record<string, unknown>[]): BeamSpec[] | null {
  if (!rows.length) return null;
  const firstKeys = Object.keys(rows[0]).map((k) => k.toLowerCase());
  const hasSpan = firstKeys.some((k) => k.includes('span') || k.includes('length'));
  const hasBeamId = firstKeys.some((k) => k.includes('beam') || k === 'id' || k.includes('mark') || k.includes('grid'));
  const hasWidthOrDepth = firstKeys.some((k) => k.includes('width') || k.includes('depth') || k.includes('size'));
  if (!hasSpan || !hasBeamId || !hasWidthOrDepth) return null;

  const findVal = (row: Record<string, unknown>, patterns: string[]): unknown => {
    for (const key of Object.keys(row)) {
      const lk = key.toLowerCase();
      if (patterns.some((p) => lk.includes(p))) return row[key];
    }
    return undefined;
  };

  const beams: BeamSpec[] = [];
  rows.forEach((row, idx) => {
    const idVal = findVal(row, ['beam id', 'beam', 'grid', 'mark', 'id']);
    if (!idVal) return;

    let spanMm = Number(findVal(row, ['clear span', 'span', 'length'])) || 4500;
    if (spanMm > 0 && spanMm < 30) spanMm = Math.round(spanMm * 1000);

    const widthMm = Number(findVal(row, ['width', 'breadth', 'b'])) || 230;
    const depthMm = Number(findVal(row, ['depth', 'd'])) || 450;
    const leftW = Number(findVal(row, ['left support', 'col 1', 'c1'])) || 300;
    const rightW = Number(findVal(row, ['right support', 'col 2', 'c2'])) || 300;

    const topThru = parseBarNotation(findVal(row, ['top through', 'top thru', 'top main']), 2, 16);
    const topExtL = parseBarNotation(findVal(row, ['top extra left', 'top extra l', 'top extra']), 2, 16);
    const topExtR = parseBarNotation(findVal(row, ['top extra right', 'top extra r', 'top extra']), topExtL.count, topExtL.dia);
    const botThru = parseBarNotation(findVal(row, ['bottom through', 'bot through', 'bot thru', 'bottom main']), 3, 16);
    const botExt = parseBarNotation(findVal(row, ['bottom extra', 'bot extra', 'curtailed']), 2, 12);

    const stirrupEndRaw = findVal(row, ['stirrup end', 'stirrup', 'rings']);
    const stirrupMidRaw = findVal(row, ['stirrup mid']);
    const st = parseStirrupNotation(stirrupEndRaw);
    const stMid = stirrupMidRaw ? parseStirrupNotation(stirrupMidRaw).endSpacing : st.midSpacing;

    beams.push(
      normalizeRawBeam(
        {
          id: String(idVal),
          floorLabel: findVal(row, ['floor', 'level', 'slab']) ?? 'Typical Floor',
          clearSpanMm: spanMm,
          leftSupportWidthMm: leftW,
          rightSupportWidthMm: rightW,
          widthMm,
          depthMm,
          concreteGrade: findVal(row, ['concrete', 'grade', 'fck']),
          steelGrade: findVal(row, ['steel', 'fy']),
          topThroughCount: topThru.count,
          topThroughDia: topThru.dia,
          topExtraLeftCount: topExtL.count,
          topExtraLeftDia: topExtL.dia,
          topExtraRightCount: topExtR.count,
          topExtraRightDia: topExtR.dia,
          bottomThroughCount: botThru.count,
          bottomThroughDia: botThru.dia,
          bottomExtraCount: botExt.count,
          bottomExtraDia: botExt.dia,
          bottomDetailMode: findVal(row, ['bottom mode', 'mode', 'detail']),
          stirrupDia: st.dia,
          stirrupLegs: st.legs,
          stirrupEndSpacingMm: st.endSpacing,
          stirrupMidSpacingMm: stMid,
        },
        idx
      )
    );
  });

  return beams.length > 0 ? beams : null;
}

function extractDxfTextSummary(dxfContent: string): string {
  const lines = dxfContent.split(/\r?\n/);
  const extractedTexts: string[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === '0' && (val === 'TEXT' || val === 'MTEXT')) {
      for (let j = i + 2; j < Math.min(i + 40, lines.length - 1); j += 2) {
        const c = lines[j].trim();
        const v = lines[j + 1].trim();
        if (c === '0') break;
        if (c === '1' || c === '3') {
          if (v) extractedTexts.push(v);
        }
      }
    }
  }
  if (extractedTexts.length > 0) {
    return `DXF Drawing Text Annotations:\n${extractedTexts.join('\n')}`;
  }
  return dxfContent.slice(0, 60000);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

async function prepareImagePayload(file: File): Promise<{ mimeType: string; base64Data: string }> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = url;
    });
    URL.revokeObjectURL(url);

    const maxDim = 1600;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w <= maxDim && h <= maxDim && file.size <= 1_500_000) {
      return {
        mimeType: file.type || 'image/png',
        base64Data: await fileToBase64(file),
      };
    }

    const scale = Math.min(1, maxDim / Math.max(w, h));
    w = Math.round(w * scale);
    h = Math.round(h * scale);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { mimeType: file.type || 'image/png', base64Data: await fileToBase64(file) };
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const commaIdx = dataUrl.indexOf(',');
    return {
      mimeType: 'image/jpeg',
      base64Data: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
    };
  } catch {
    return {
      mimeType: file.type || 'image/png',
      base64Data: await fileToBase64(file),
    };
  }
}

async function callServerExtraction(payload: {
  fileName: string;
  mimeType?: string;
  base64Data?: string;
  textContent?: string;
}): Promise<ParseResult> {
  const res = await fetch('/api/parse-beam-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as {
    beams?: Record<string, unknown>[];
    notes?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || `Server returned ${res.status}`);
  }

  const beams = (data.beams ?? []).map((b, idx) => normalizeRawBeam(b, idx));
  if (beams.length === 0) {
    throw new Error(
      data.notes || 'Could not detect any RCC beam dimensions or continuous grid spans in this file.'
    );
  }

  return {
    beams,
    notes: data.notes || `Extracted ${beams.length} continuous beam line(s) from ${payload.fileName}.`,
    sourceMethod: 'ai_extraction',
  };
}

export async function parseUploadedBeamFile(file: File): Promise<ParseResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  // 1. JSON beam array
  if (ext === 'json') {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { beams?: unknown[] }).beams)
        ? (parsed as { beams: unknown[] }).beams
        : [parsed];
    const beams = arr
      .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
      .map((x, idx) => normalizeRawBeam(x, idx));
    if (beams.length > 0) {
      return {
        beams,
        notes: `Loaded ${beams.length} beam line(s) directly from JSON.`,
        sourceMethod: 'direct',
      };
    }
  }

  // 2. Excel / CSV spreadsheets
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    const buf = await file.arrayBuffer();
    const workbook = XLSX.read(buf, { type: 'array' });
    const sheetTexts: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const directBeams = tryDeterministicTableParse(rows);
      if (directBeams) {
        return {
          beams: directBeams,
          notes: `Parsed ${directBeams.length} beam(s) directly from spreadsheet "${sheetName}".`,
          sourceMethod: 'direct',
        };
      }
      sheetTexts.push(`--- Sheet: ${sheetName} ---\n${XLSX.utils.sheet_to_csv(sheet)}`);
    }

    return callServerExtraction({
      fileName: file.name,
      textContent: sheetTexts.join('\n\n'),
    });
  }

  // 3. AutoCAD DXF (deterministic geometric parser first, AI fallback if no beam marks found)
  if (ext === 'dxf') {
    const text = await file.text();
    const directDxf = parseDxfBeamGrid(text);
    if (directDxf && directDxf.beams.length > 0) {
      return {
        beams: directDxf.beams,
        notes: directDxf.notes,
        sourceMethod: 'direct',
      };
    }
    const summary = extractDxfTextSummary(text);
    return callServerExtraction({
      fileName: file.name,
      textContent: summary,
    });
  }

  // 4. Plain text / schedule notes
  if (ext === 'txt' || ext === 'md') {
    const text = await file.text();
    return callServerExtraction({
      fileName: file.name,
      textContent: text,
    });
  }

  // 5. Images & PDFs (multimodal extraction via server Gemini endpoint)
  const isImage = file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(ext);
  if (isImage) {
    const { mimeType, base64Data } = await prepareImagePayload(file);
    return callServerExtraction({
      fileName: file.name,
      mimeType,
      base64Data,
    });
  }

  const mime = file.type || (ext === 'pdf' ? 'application/pdf' : 'application/octet-stream');
  const base64Data = await fileToBase64(file);
  return callServerExtraction({
    fileName: file.name,
    mimeType: mime,
    base64Data,
  });
}
