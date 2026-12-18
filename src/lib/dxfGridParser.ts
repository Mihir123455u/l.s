import type { BeamSpanSpec, BeamSpec, SupportColumnSpec } from '../types/beam';

interface DxfTextEntity {
  text: string;
  x: number;
  y: number;
  angleDeg: number;
  layer: string;
  color: number;
}

interface DxfLineEntity {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: string;
  color: number;
}

interface DxfBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
  layer: string;
  color: number;
}

interface BlockColDef {
  w: number;
  h: number;
  offsetX: number;
  offsetY: number;
  isBlue: boolean;
  isColumnLike: boolean;
}

function cleanDxfText(raw: string): string {
  return raw
    .replace(/\\P/gi, ' ')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/[{}]/g, '')
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[dD]/g, '°')
    .replace(/\s+/g, ' ')
    .trim();
}

interface ParsedMark {
  exactName: string;
  base: string;
  suffix: string;
}

function parseBeamMark(rawText: string): ParsedMark | null {
  const cleaned = rawText.trim().toUpperCase();
  if (cleaned.includes('@') || cleaned.includes('%%C')) return null;

  const normalized = cleaned.replace(/^BEAM\s+/, 'B');
  const firstToken = normalized.split(/[\s(:=]+/)[0] ?? '';
  if (!firstToken || firstToken.length > 14) return null;
  if (firstToken.endsWith('#') || firstToken.endsWith('Ø')) return null;

  // Match B1, B1A, BM1, BM-1A, PB1, FB2B, SB1, GB1, HB1, VB1, TB1, 1B1, 2B1A
  const m = firstToken.match(/^((?:BM|[A-Z0-9]{0,2}B)-?\d+)([-]?[A-Z0-9]{0,3})$/);
  if (!m) return null;

  const baseNorm = m[1].replace(/-/g, '');
  const suffixNorm = (m[2] || '').replace(/-/g, '');

  return {
    exactName: firstToken,
    base: baseNorm,
    suffix: suffixNorm,
  };
}

function parseSizeText(text: string): { b: number; D: number } | null {
  const cleaned = text.replace(/\s+/g, '');
  const mmMatch = cleaned.match(/(\d{3})\s*[xX*×]\s*(\d{3})/);
  if (mmMatch) {
    const b = parseInt(mmMatch[1], 10);
    const D = parseInt(mmMatch[2], 10);
    if (b >= 120 && b <= 1000 && D >= 150 && D <= 1800) {
      return { b, D };
    }
  }
  const inMatch = cleaned.match(/(\d{1,2}(?:\.\d+)?)\s*["”]\s*[xX*×]\s*(\d{1,2}(?:\.\d+)?)\s*["”]?/);
  if (inMatch) {
    return {
      b: Math.round(parseFloat(inMatch[1]) * 25.4),
      D: Math.round(parseFloat(inMatch[2]) * 25.4),
    };
  }
  return null;
}

function suffixRank(suffix: string): number {
  if (!suffix) return 0;
  if (/^\d+$/.test(suffix)) return parseInt(suffix, 10);
  let val = 0;
  for (let i = 0; i < suffix.length; i++) {
    val = val * 36 + (suffix.charCodeAt(i) - 54);
  }
  return val;
}

function isBlueTrueColor(rgb: number): boolean {
  if (!rgb) return false;
  const r = (rgb >> 16) & 0xff;
  const g = (rgb >> 8) & 0xff;
  const b = rgb & 0xff;
  return b > 130 && b > r + 40 && b > g + 25;
}

function isBlueColor(color: number, trueColor: number): boolean {
  return (
    color === 5 ||
    color === 140 ||
    color === 150 ||
    color === 160 ||
    color === 170 ||
    color === 4 ||
    isBlueTrueColor(trueColor)
  );
}

function detectUnitToMmScale(insUnits: number, rawSpans: number[]): number {
  if (insUnits === 6 && rawSpans.some((s) => s > 0.8 && s < 25)) return 1000;
  if (insUnits === 1 && rawSpans.some((s) => s > 35 && s < 600)) return 25.4;
  if (insUnits === 2 && rawSpans.some((s) => s > 2.5 && s < 50)) return 304.8;
  if (insUnits === 4 && rawSpans.some((s) => s >= 800)) return 1;

  if (rawSpans.length === 0) return 1;
  const sorted = [...rawSpans].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (median > 0 && median < 25) return 1000;
  if (median >= 25 && median < 400) return 25.4;
  return 1;
}

function isVerticalAngle(angleDeg: number): boolean {
  const norm = ((angleDeg % 180) + 180) % 180;
  return norm >= 55 && norm <= 125;
}

export function parseDxfBeamGrid(dxfContent: string): { beams: BeamSpec[]; notes: string } | null {
  const lines = dxfContent.split(/\r?\n/);
  let insUnits = 0;
  let section: 'NONE' | 'HEADER' | 'TABLES' | 'BLOCKS' | 'ENTITIES' = 'NONE';
  let waitingInsUnits = false;
  let activeTable = '';
  let activeBlockName = '';
  let activeBlockBoxes: Array<{ minX: number; maxX: number; minY: number; maxY: number; isBlue: boolean }> = [];

  const layerColors = new Map<string, { color: number; trueColor: number }>();
  const blockColDefs = new Map<string, BlockColDef>();

  const texts: DxfTextEntity[] = [];
  const lineEntities: DxfLineEntity[] = [];
  const columnBoxes: DxfBox[] = [];
  const colLabels: Array<{ name: string; x: number; y: number }> = [];
  const sizeLabels: Array<{ b: number; D: number; x: number; y: number }> = [];

  let activePolyline: {
    xs: number[];
    ys: number[];
    closed: boolean;
    layer: string;
    color: number;
    trueColor: number;
  } | null = null;

  const resolveColor = (layer: string, rawColor: number, rawTrueColor: number) => {
    if (rawColor !== 256 && rawColor !== 0 && rawColor !== 7) {
      return { color: rawColor, trueColor: rawTrueColor };
    }
    const layerMeta = layerColors.get(layer.toUpperCase());
    if (layerMeta && (rawColor === 256 || rawColor === 0)) {
      return {
        color: layerMeta.color,
        trueColor: rawTrueColor || layerMeta.trueColor,
      };
    }
    return { color: rawColor === 256 ? 7 : rawColor, trueColor: rawTrueColor };
  };

  let i = 0;
  while (i < lines.length - 1) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    i += 2;

    if (code === '2' && (val === 'HEADER' || val === 'TABLES' || val === 'BLOCKS' || val === 'ENTITIES')) {
      section = val;
      activeTable = '';
      activeBlockName = '';
      activePolyline = null;
      continue;
    }
    if (code === '0' && val === 'ENDSEC') {
      section = 'NONE';
      activeTable = '';
      activeBlockName = '';
      activePolyline = null;
      continue;
    }

    if (section === 'HEADER') {
      if (code === '9' && val === '$INSUNITS') {
        waitingInsUnits = true;
      } else if (waitingInsUnits && code === '70') {
        insUnits = parseInt(val, 10) || 0;
        waitingInsUnits = false;
      }
      continue;
    }

    if (section === 'TABLES') {
      if (code === '0') {
        const type = val;
        const pairs: Array<[string, string]> = [];
        while (i < lines.length - 1 && lines[i].trim() !== '0') {
          pairs.push([lines[i].trim(), lines[i + 1].trim()]);
          i += 2;
        }
        if (type === 'TABLE') {
          const namePair = pairs.find(([c]) => c === '2');
          activeTable = namePair ? namePair[1].toUpperCase() : '';
        } else if (type === 'ENDTAB') {
          activeTable = '';
        } else if (type === 'LAYER' && activeTable === 'LAYER') {
          let name = '';
          let color = 7;
          let trueColor = 0;
          for (const [c, v] of pairs) {
            if (c === '2') name = v.toUpperCase();
            if (c === '62') color = Math.abs(parseInt(v, 10) || 7);
            if (c === '420') trueColor = parseInt(v, 10) || 0;
          }
          if (name) layerColors.set(name, { color, trueColor });
        }
      }
      continue;
    }

    if (section === 'BLOCKS') {
      if (code === '0') {
        const type = val;
        const pairs: Array<[string, string]> = [];
        while (i < lines.length - 1 && lines[i].trim() !== '0') {
          pairs.push([lines[i].trim(), lines[i + 1].trim()]);
          i += 2;
        }
        if (type === 'BLOCK') {
          const namePair = pairs.find(([c]) => c === '2');
          activeBlockName = namePair ? namePair[1].toUpperCase() : '';
          activeBlockBoxes = [];
        } else if (type === 'ENDBLK') {
          if (activeBlockName && activeBlockBoxes.length > 0) {
            const minX = Math.min(...activeBlockBoxes.map((b) => b.minX));
            const maxX = Math.max(...activeBlockBoxes.map((b) => b.maxX));
            const minY = Math.min(...activeBlockBoxes.map((b) => b.minY));
            const maxY = Math.max(...activeBlockBoxes.map((b) => b.maxY));
            const w = maxX - minX;
            const h = maxY - minY;
            const anyBlue = activeBlockBoxes.some((b) => b.isBlue);
            const isColName = /col|pill|stanch/i.test(activeBlockName);
            if (w > 0 && h > 0 && w / h < 4 && h / w < 4) {
              blockColDefs.set(activeBlockName, {
                w,
                h,
                offsetX: (minX + maxX) / 2,
                offsetY: (minY + maxY) / 2,
                isBlue: anyBlue,
                isColumnLike: isColName || anyBlue || activeBlockBoxes.length <= 4,
              });
            }
          }
          activeBlockName = '';
          activeBlockBoxes = [];
        } else if (activeBlockName && (type === 'LWPOLYLINE' || type === 'SOLID' || type === 'HATCH')) {
          let layer = '';
          let rawColor = 256;
          let rawTrue = 0;
          const xs: number[] = [];
          const ys: number[] = [];
          for (const [c, v] of pairs) {
            if (c === '8') layer = v;
            if (c === '62') rawColor = parseInt(v, 10) || 7;
            if (c === '420') rawTrue = parseInt(v, 10) || 0;
            if (c === '10' || c === '11' || c === '12' || c === '13') xs.push(parseFloat(v) || 0);
            if (c === '20' || c === '21' || c === '22' || c === '23') ys.push(parseFloat(v) || 0);
          }
          const resolved = resolveColor(layer, rawColor, rawTrue);
          if (xs.length >= 2 && ys.length >= 2) {
            activeBlockBoxes.push({
              minX: Math.min(...xs),
              maxX: Math.max(...xs),
              minY: Math.min(...ys),
              maxY: Math.max(...ys),
              isBlue: isBlueColor(resolved.color, resolved.trueColor),
            });
          }
        }
      }
      continue;
    }

    if (section !== 'ENTITIES') continue;

    if (code === '0') {
      const entityType = val;
      const pairs: Array<[string, string]> = [];
      while (i < lines.length - 1 && lines[i].trim() !== '0') {
        pairs.push([lines[i].trim(), lines[i + 1].trim()]);
        i += 2;
      }

      let layer = '';
      let rawColor = 256;
      let rawTrueColor = 0;
      for (const [c, v] of pairs) {
        if (c === '8') layer = v;
        if (c === '62') rawColor = parseInt(v, 10) || 7;
        if (c === '420') rawTrueColor = parseInt(v, 10) || 0;
      }
      const { color, trueColor } = resolveColor(layer, rawColor, rawTrueColor);
      const entityIsBlue = isBlueColor(color, trueColor);
      const isColLayer = /col|pill|grid/i.test(layer);

      if (entityType === 'POLYLINE') {
        let closed = false;
        for (const [c, v] of pairs) {
          if (c === '70' && (parseInt(v, 10) & 1) === 1) closed = true;
        }
        activePolyline = { xs: [], ys: [], closed, layer, color, trueColor };
        continue;
      }

      if (entityType === 'VERTEX' && activePolyline) {
        let vx = 0;
        let vy = 0;
        for (const [c, v] of pairs) {
          if (c === '10') vx = parseFloat(v) || 0;
          if (c === '20') vy = parseFloat(v) || 0;
        }
        activePolyline.xs.push(vx);
        activePolyline.ys.push(vy);
        continue;
      }

      if (entityType === 'SEQEND' && activePolyline) {
        const poly = activePolyline;
        activePolyline = null;
        if (poly.xs.length >= 2) {
          const isClosedLoop =
            poly.closed ||
            (poly.xs.length >= 4 &&
              Math.hypot(poly.xs[0] - poly.xs[poly.xs.length - 1], poly.ys[0] - poly.ys[poly.ys.length - 1]) < 1e-2);
          if (isClosedLoop && poly.xs.length >= 3) {
            const minX = Math.min(...poly.xs);
            const maxX = Math.max(...poly.xs);
            const minY = Math.min(...poly.ys);
            const maxY = Math.max(...poly.ys);
            const w = maxX - minX;
            const h = maxY - minY;
            const polyBlue = isBlueColor(poly.color, poly.trueColor);
            if (w > 0 && h > 0 && (/col|pill|grid/i.test(poly.layer) || polyBlue || (w / h < 4 && h / w < 4))) {
              columnBoxes.push({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w, h, layer: poly.layer, color: poly.color });
            }
          } else {
            for (let k = 0; k < poly.xs.length - 1; k++) {
              lineEntities.push({
                x1: poly.xs[k],
                y1: poly.ys[k],
                x2: poly.xs[k + 1],
                y2: poly.ys[k + 1],
                layer: poly.layer,
                color: poly.color,
              });
            }
          }
        }
        continue;
      }

      if (entityType === 'TEXT' || entityType === 'MTEXT' || entityType === 'ATTRIB') {
        let x10 = 0;
        let y20 = 0;
        let x11: number | null = null;
        let y21: number | null = null;
        let hAlign = 0;
        let angleDeg = 0;
        let txt = '';
        for (const [c, v] of pairs) {
          if (c === '10') x10 = parseFloat(v) || 0;
          if (c === '20') y20 = parseFloat(v) || 0;
          if (c === '11') x11 = parseFloat(v) || 0;
          if (c === '21') y21 = parseFloat(v) || 0;
          if (c === '72') hAlign = parseInt(v, 10) || 0;
          if (c === '50') angleDeg = parseFloat(v) || 0;
          if (c === '1' || c === '3') txt += v;
        }
        const x = hAlign > 0 && x11 !== null ? x11 : x10;
        const y = hAlign > 0 && y21 !== null ? y21 : y20;
        const cleaned = cleanDxfText(txt);
        if (cleaned) {
          texts.push({ text: cleaned, x, y, angleDeg, layer, color });
          const colMatch = cleaned.match(/^(C\d+[A-Z]?)$/i);
          if (colMatch) colLabels.push({ name: colMatch[1].toUpperCase(), x, y });
          const sz = parseSizeText(cleaned);
          if (sz) sizeLabels.push({ ...sz, x, y });
        }
      } else if (entityType === 'LINE') {
        let x1 = 0;
        let y1 = 0;
        let x2 = 0;
        let y2 = 0;
        for (const [c, v] of pairs) {
          if (c === '10') x1 = parseFloat(v) || 0;
          if (c === '20') y1 = parseFloat(v) || 0;
          if (c === '11') x2 = parseFloat(v) || 0;
          if (c === '21') y2 = parseFloat(v) || 0;
        }
        lineEntities.push({ x1, y1, x2, y2, layer, color });
      } else if (entityType === 'LWPOLYLINE' || entityType === 'SOLID' || entityType === 'HATCH') {
        const xs: number[] = [];
        const ys: number[] = [];
        let closed = entityType === 'SOLID' || entityType === 'HATCH';
        for (const [c, v] of pairs) {
          if (c === '70' && (parseInt(v, 10) & 1) === 1) closed = true;
          if (c === '10' || c === '11' || c === '12' || c === '13') xs.push(parseFloat(v) || 0);
          if (c === '20' || c === '21' || c === '22' || c === '23') ys.push(parseFloat(v) || 0);
        }
        const isClosedGeom =
          closed ||
          (xs.length >= 4 && Math.hypot(xs[0] - xs[xs.length - 1], ys[0] - ys[ys.length - 1]) < 1e-2);

        if (isClosedGeom && xs.length >= 3 && ys.length >= 3) {
          const minX = Math.min(...xs);
          const maxX = Math.max(...xs);
          const minY = Math.min(...ys);
          const maxY = Math.max(...ys);
          const w = maxX - minX;
          const h = maxY - minY;
          if (w > 0 && h > 0 && (isColLayer || entityIsBlue || (w / h < 4 && h / w < 4))) {
            columnBoxes.push({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w, h, layer, color });
          }
        } else if (xs.length >= 2 && entityType === 'LWPOLYLINE') {
          for (let k = 0; k < xs.length - 1; k++) {
            lineEntities.push({ x1: xs[k], y1: ys[k], x2: xs[k + 1], y2: ys[k + 1], layer, color });
          }
        }
      } else if (entityType === 'INSERT') {
        let x = 0;
        let y = 0;
        let sx = 1;
        let sy = 1;
        let blockName = '';
        for (const [c, v] of pairs) {
          if (c === '2') blockName = v.toUpperCase();
          if (c === '10') x = parseFloat(v) || 0;
          if (c === '20') y = parseFloat(v) || 0;
          if (c === '41') sx = parseFloat(v) || 1;
          if (c === '42') sy = parseFloat(v) || 1;
        }
        const def = blockColDefs.get(blockName);
        if (isColLayer || /col|pill|stanch/i.test(blockName) || entityIsBlue || def?.isColumnLike) {
          columnBoxes.push({
            cx: x + (def ? def.offsetX * sx : 0),
            cy: y + (def ? def.offsetY * sy : 0),
            w: def ? Math.abs(def.w * sx) : 0,
            h: def ? Math.abs(def.h * sy) : 0,
            layer,
            color,
          });
        }
      }
    }
  }

  // Extract ALL beam marks (horizontal AND vertical) across the entire DXF file
  interface BeamMarkNode {
    exactName: string;
    base: string;
    suffix: string;
    x: number;
    y: number;
    angleDeg: number;
  }

  const beamMarks: BeamMarkNode[] = [];
  for (const t of texts) {
    const parsed = parseBeamMark(t.text);
    if (parsed) {
      beamMarks.push({ ...parsed, x: t.x, y: t.y, angleDeg: t.angleDeg });
      const inlineSize = parseSizeText(t.text);
      if (inlineSize) {
        sizeLabels.push({ ...inlineSize, x: t.x, y: t.y });
      }
    }
  }

  if (beamMarks.length === 0 && (columnBoxes.length < 2 || lineEntities.length < 2)) {
    return null;
  }

  // Group by base mark (B1 -> [B1, B1A, B1B...], B2 -> [B2, B2C...])
  const baseGroups = new Map<string, BeamMarkNode[]>();
  for (const bm of beamMarks) {
    const arr = baseGroups.get(bm.base) ?? [];
    arr.push(bm);
    baseGroups.set(bm.base, arr);
  }

  // Detect DXF drawing units -> mm scale
  const rawSpans: number[] = [];
  for (const arr of baseGroups.values()) {
    if (arr.length > 1) {
      const sorted = [...arr].sort((a, b) => suffixRank(a.suffix) - suffixRank(b.suffix));
      for (let k = 0; k < sorted.length - 1; k++) {
        const d = Math.hypot(sorted[k + 1].x - sorted[k].x, sorted[k + 1].y - sorted[k].y);
        if (d > 0.1) rawSpans.push(d);
      }
    }
  }
  for (const l of lineEntities) {
    const d = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
    if (d > 0.5) rawSpans.push(d);
  }

  const unitScale = detectUnitToMmScale(insUnits, rawSpans);

  // Filter valid column boxes (between 120mm and 1800mm in scaled units)
  const validCols: DxfBox[] = columnBoxes.filter((cb) => {
    if (cb.w === 0 && cb.h === 0) return true;
    const wMm = cb.w * unitScale;
    const hMm = cb.h * unitScale;
    return wMm >= 120 && wMm <= 1800 && hMm >= 120 && hMm <= 1800;
  });

  // Also detect exploded 4-line rectangles on blue / column layers as columns
  const shortSegments = lineEntities.filter((l) => {
    const lenMm = Math.hypot(l.x2 - l.x1, l.y2 - l.y1) * unitScale;
    return lenMm >= 150 && lenMm <= 1500 && (isBlueColor(l.color, 0) || /col|pill/i.test(l.layer));
  });
  const horizSegs = shortSegments.filter((l) => Math.abs(l.y2 - l.y1) * unitScale < 25);
  const vertSegs = shortSegments.filter((l) => Math.abs(l.x2 - l.x1) * unitScale < 25);
  for (let a = 0; a < horizSegs.length; a++) {
    for (let bIdx = a + 1; bIdx < horizSegs.length; bIdx++) {
      const s1 = horizSegs[a];
      const s2 = horizSegs[bIdx];
      const x1a = Math.min(s1.x1, s1.x2);
      const x1b = Math.max(s1.x1, s1.x2);
      const x2a = Math.min(s2.x1, s2.x2);
      const x2b = Math.max(s2.x1, s2.x2);
      const hMm = Math.abs(s1.y1 - s2.y1) * unitScale;
      if (
        hMm >= 150 &&
        hMm <= 1500 &&
        Math.abs(x1a - x2a) * unitScale < 30 &&
        Math.abs(x1b - x2b) * unitScale < 30
      ) {
        const w = ((x1b - x1a) + (x2b - x2a)) / 2;
        const h = Math.abs(s1.y1 - s2.y1);
        const cx = (x1a + x1b) / 2;
        const cy = (s1.y1 + s2.y1) / 2;
        // Confirm at least one matching vertical side exists nearby
        const hasVert = vertSegs.some(
          (vs) =>
            Math.abs((vs.y1 + vs.y2) / 2 - cy) * unitScale < 40 &&
            (Math.abs(vs.x1 - x1a) * unitScale < 30 || Math.abs(vs.x1 - x1b) * unitScale < 30)
        );
        if (hasVert) {
          validCols.push({ cx, cy, w, h, layer: s1.layer, color: s1.color });
        }
      }
    }
  }

  // Helper: pick best column alignment cluster along a given axis (horiz = Y-cluster, vert = X-cluster)
  const findBestColumnCluster = (
    members: BeamMarkNode[],
    isHorizontal: boolean
  ): { axisCoord: number; cols: DxfBox[] } => {
    const avgPerp = members.reduce((a, m) => a + (isHorizontal ? m.y : m.x), 0) / members.length;
    const minAlong = Math.min(...members.map((m) => (isHorizontal ? m.x : m.y)));
    const maxAlong = Math.max(...members.map((m) => (isHorizontal ? m.x : m.y)));
    const perpTolRaw = 1600 / unitScale;
    const clusterBandRaw = 420 / unitScale;

    const candidates = validCols.filter(
      (cb) => Math.abs((isHorizontal ? cb.cy : cb.cx) - avgPerp) <= perpTolRaw
    );

    if (candidates.length === 0) {
      return { axisCoord: avgPerp, cols: [] };
    }

    // Group candidates into perpendicular grid-line clusters
    const clusters: Array<{ centerPerp: number; items: DxfBox[] }> = [];
    for (const cb of candidates) {
      const pVal = isHorizontal ? cb.cy : cb.cx;
      let target = clusters.find((cl) => Math.abs(cl.centerPerp - pVal) <= clusterBandRaw);
      if (!target) {
        target = { centerPerp: pVal, items: [] };
        clusters.push(target);
      }
      target.items.push(cb);
      target.centerPerp =
        target.items.reduce((acc, item) => acc + (isHorizontal ? item.cy : item.cx), 0) / target.items.length;
    }

    // Deduplicate overlapping boxes (e.g. outline + hatch) within each cluster and score it
    const scored = clusters.map((cl) => {
      const sorted = [...cl.items].sort((a, b) => (isHorizontal ? a.cx - b.cx : b.cy - a.cy));
      const deduped: DxfBox[] = [];
      for (const cb of sorted) {
        const prev = deduped[deduped.length - 1];
        if (!prev) {
          deduped.push(cb);
        } else {
          const distMm = Math.abs(isHorizontal ? cb.cx - prev.cx : cb.cy - prev.cy) * unitScale;
          if (distMm <= 280) {
            if (cb.w > prev.w || cb.h > prev.h) {
              deduped[deduped.length - 1] = cb;
            }
          } else {
            deduped.push(cb);
          }
        }
      }

      // Count how many columns lie near or straddle the beam marks' along-axis span
      const spanPadRaw = 6500 / unitScale;
      const inRange = deduped.filter((cb) => {
        const cAlong = isHorizontal ? cb.cx : cb.cy;
        return cAlong >= minAlong - spanPadRaw && cAlong <= maxAlong + spanPadRaw;
      });
      const distToTextMm = Math.abs(cl.centerPerp - avgPerp) * unitScale;
      const score = inRange.length * 1000 - distToTextMm;
      return { axisCoord: cl.centerPerp, cols: deduped, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return { axisCoord: scored[0].axisCoord, cols: scored[0].cols };
  };

  // Sort base groups naturally: B1, B2, B3...
  const sortedGroupKeys = Array.from(baseGroups.keys()).sort((a, b) => {
    const na = parseInt(a.replace(/\D+/g, ''), 10) || 0;
    const nb = parseInt(b.replace(/\D+/g, ''), 10) || 0;
    return na !== nb ? na - nb : a.localeCompare(b);
  });

  // Build collinear runs for BOTH horizontal and vertical beams
  const collinearRuns: Array<{ baseKey: string; members: BeamMarkNode[]; isHorizontal: boolean }> = [];
  const lineTolRaw = 1000 / unitScale;

  for (const baseKey of sortedGroupKeys) {
    const allMembers = [...baseGroups.get(baseKey)!];

    if (allMembers.length === 1) {
      const m = allMembers[0];
      let isHorizontal = !isVerticalAngle(m.angleDeg);

      // Confirm with column pairs straddling horizontally vs vertically if rotation is 0
      if (!isVerticalAngle(m.angleDeg)) {
        const hCluster = findBestColumnCluster([m], true);
        const vCluster = findBestColumnCluster([m], false);
        const hasHStraddle =
          hCluster.cols.some((c) => c.cx < m.x) && hCluster.cols.some((c) => c.cx > m.x);
        const hasVStraddle =
          vCluster.cols.some((c) => c.cy > m.y) && vCluster.cols.some((c) => c.cy < m.y);
        if (!hasHStraddle && hasVStraddle) {
          isHorizontal = false;
        }
      }
      collinearRuns.push({ baseKey, members: allMembers, isHorizontal });
      continue;
    }

    // Partition into horizontal vs vertical members if rotated, otherwise compare axis spread
    const horizCandidates = allMembers.filter((m) => !isVerticalAngle(m.angleDeg));
    const vertCandidates = allMembers.filter((m) => isVerticalAngle(m.angleDeg));

    const clusterIntoLines = (list: BeamMarkNode[], forceHorizontal?: boolean) => {
      if (list.length === 0) return;
      const xs = list.map((m) => m.x);
      const ys = list.map((m) => m.y);
      const spreadX = Math.max(...xs) - Math.min(...xs);
      const spreadY = Math.max(...ys) - Math.min(...ys);
      const primaryHorizontal = forceHorizontal !== undefined ? forceHorizontal : spreadX >= spreadY;

      const remaining = [...list];
      while (remaining.length > 0) {
        const seed = remaining.shift()!;
        const cluster = [seed];
        for (let idx = remaining.length - 1; idx >= 0; idx--) {
          const cand = remaining[idx];
          const perpDiff = primaryHorizontal ? Math.abs(cand.y - seed.y) : Math.abs(cand.x - seed.x);
          if (perpDiff <= lineTolRaw) {
            cluster.push(cand);
            remaining.splice(idx, 1);
          }
        }
        cluster.sort((a, b) => {
          const diff = primaryHorizontal ? a.x - b.x : b.y - a.y;
          if (Math.abs(diff) > 1e-3) return diff;
          return suffixRank(a.suffix) - suffixRank(b.suffix);
        });
        collinearRuns.push({ baseKey, members: cluster, isHorizontal: primaryHorizontal });
      }
    };

    if (horizCandidates.length > 0 && vertCandidates.length > 0) {
      clusterIntoLines(horizCandidates, true);
      clusterIntoLines(vertCandidates, false);
    } else {
      clusterIntoLines(allMembers);
    }
  }

  let globalColCounter = 1;
  const beams: BeamSpec[] = [];
  const coveredRuns: Array<{ isHorizontal: boolean; axisPerp: number; minAlong: number; maxAlong: number }> = [];

  const makeDefaultSpan = (spanName: string, clearSpanMm: number): BeamSpanSpec => ({
    spanName,
    clearSpanMm,
    topThroughCount: 2,
    topThroughDia: 16,
    topExtraLeftCount: 2,
    topExtraLeftDia: 16,
    topExtraRightCount: 2,
    topExtraRightDia: 16,
    bottomThroughCount: 3,
    bottomThroughDia: 16,
    bottomExtraCount: 2,
    bottomExtraDia: 12,
    stirrupDia: 8,
    stirrupLegs: 2,
    stirrupEndSpacingMm: 125,
    stirrupMidSpacingMm: 150,
  });

  const buildColLabel = (cb: DxfBox): { name: string; widthMm: number } => {
    let colName = `C${globalColCounter++}`;
    let colWidthMm = 300;
    const rawW = cb.w * unitScale;
    const rawH = cb.h * unitScale;
    const dim = Math.max(rawW, rawH);
    if (dim >= 150 && dim <= 1200) {
      colWidthMm = Math.round(dim / 10) * 10;
    }
    let bestLblDist = 900 / unitScale;
    for (const cl of colLabels) {
      const d = Math.hypot(cl.x - cb.cx, cl.y - cb.cy);
      if (d < bestLblDist) {
        bestLblDist = d;
        colName = cl.name;
      }
    }
    return { name: colName, widthMm: colWidthMm };
  };

  for (const run of collinearRuns) {
    const { baseKey, members, isHorizontal } = run;

    const avgX = members.reduce((a, m) => a + m.x, 0) / members.length;
    const avgY = members.reduce((a, m) => a + m.y, 0) / members.length;

    let widthMm = 230;
    let depthMm = 450;
    let bestSizeDist = 3000 / unitScale;
    for (const sz of sizeLabels) {
      const d = Math.hypot(sz.x - avgX, sz.y - avgY);
      if (d < bestSizeDist) {
        bestSizeDist = d;
        widthMm = sz.b;
        depthMm = sz.D;
      }
    }

    const { cols: lineCols } = findBestColumnCluster(members, isHorizontal);

    // Find other beam marks on this exact same grid line so we don't steal a separate beam's far columns
    const axisPerp =
      lineCols.length > 0
        ? lineCols.reduce((a, c) => a + (isHorizontal ? c.cy : c.cx), 0) / lineCols.length
        : isHorizontal
          ? avgY
          : avgX;
    const sameGridOtherMarks = beamMarks.filter(
      (bm) =>
        bm.base !== baseKey &&
        Math.abs((isHorizontal ? bm.y : bm.x) - axisPerp) * unitScale <= 1500
    );

    // Select ALL columns belonging to this continuous beam line (bounding + all intermediate columns!)
    const memCoords = members.map((m) => (isHorizontal ? m.x : m.y));
    const firstMem = isHorizontal ? Math.min(...memCoords) : Math.max(...memCoords);
    const lastMem = isHorizontal ? Math.max(...memCoords) : Math.min(...memCoords);

    let activeCols: DxfBox[] = [];
    if (lineCols.length >= 2) {
      // Find leftmost/topmost bounding column just before firstMem, and rightmost/bottommost just after lastMem
      let startColIdx = -1;
      let endColIdx = -1;

      for (let cIdx = 0; cIdx < lineCols.length; cIdx++) {
        const cCoord = isHorizontal ? lineCols[cIdx].cx : lineCols[cIdx].cy;
        if (isHorizontal ? cCoord <= firstMem : cCoord >= firstMem) {
          startColIdx = cIdx;
        }
        if (isHorizontal ? cCoord >= lastMem : cCoord <= lastMem) {
          if (endColIdx === -1) endColIdx = cIdx;
        }
      }

      if (startColIdx === -1) startColIdx = 0;
      if (endColIdx === -1) endColIdx = lineCols.length - 1;

      // Also expand outward if there are no other beam marks past startColIdx/endColIdx within typical bay distance
      // (This handles cases where end span labels are missing or omitted!)
      if (sameGridOtherMarks.length === 0 && lineCols.length > endColIdx - startColIdx + 1) {
        startColIdx = 0;
        endColIdx = lineCols.length - 1;
      }

      if (endColIdx > startColIdx) {
        activeCols = lineCols.slice(startColIdx, endColIdx + 1);
      }
    }

    const spans: BeamSpanSpec[] = [];
    const columns: SupportColumnSpec[] = [];

    const makeDefaultSpan = (spanName: string, clearSpanMm: number): BeamSpanSpec => ({
      spanName,
      clearSpanMm,
      topThroughCount: 2,
      topThroughDia: 16,
      topExtraLeftCount: 2,
      topExtraLeftDia: 16,
      topExtraRightCount: 2,
      topExtraRightDia: 16,
      bottomThroughCount: 3,
      bottomThroughDia: 16,
      bottomExtraCount: 2,
      bottomExtraDia: 12,
      stirrupDia: 8,
      stirrupLegs: 2,
      stirrupEndSpacingMm: 125,
      stirrupMidSpacingMm: 150,
    });

    if (activeCols.length >= 2 && activeCols.length - 1 >= members.length) {
      // Every pair of consecutive columns forms a span — ZERO columns dropped!
      for (let k = 0; k < activeCols.length - 1; k++) {
        const cLeft = activeCols[k];
        const cRight = activeCols[k + 1];
        const c2cMm = Math.abs(isHorizontal ? cRight.cx - cLeft.cx : cLeft.cy - cRight.cy) * unitScale;
        const w1 = cLeft.w > 0 ? Math.round((isHorizontal ? cLeft.w : cLeft.h) * unitScale) : 300;
        const w2 = cRight.w > 0 ? Math.round((isHorizontal ? cRight.w : cRight.h) * unitScale) : 300;
        const rawClear = Math.round(c2cMm - (w1 + w2) / 2);
        const clearSpanMm =
          rawClear >= 600 && rawClear <= 18000 ? Math.round(rawClear / 25) * 25 : 4200;

        // Find the beam mark closest to this bay
        const bayMid = isHorizontal ? (cLeft.cx + cRight.cx) / 2 : (cLeft.cy + cRight.cy) / 2;
        let bestMem = members[Math.min(k, members.length - 1)];
        let bestDist = Infinity;
        for (const mem of members) {
          const mCoord = isHorizontal ? mem.x : mem.y;
          const d = Math.abs(mCoord - bayMid);
          if (d < bestDist) {
            bestDist = d;
            bestMem = mem;
          }
        }
        const spanName =
          activeCols.length - 1 === members.length
            ? members[k].exactName
            : bestDist * unitScale < clearSpanMm * 0.65
              ? bestMem.exactName
              : `${baseKey}${k === 0 ? '' : String.fromCharCode(64 + k)}`;

        spans.push(makeDefaultSpan(spanName, clearSpanMm));
      }

      for (let cIdx = 0; cIdx < activeCols.length; cIdx++) {
        const cb = activeCols[cIdx];
        let colName = `C${globalColCounter++}`;
        let colWidthMm = 300;
        const rawW = (isHorizontal ? cb.w : cb.h) * unitScale;
        if (rawW >= 150 && rawW <= 1200) {
          colWidthMm = Math.round(rawW / 10) * 10;
        }
        let bestLblDist = 900 / unitScale;
        for (const cl of colLabels) {
          const d = Math.hypot(cl.x - cb.cx, cl.y - cb.cy);
          if (d < bestLblDist) {
            bestLblDist = d;
            colName = cl.name;
          }
        }
        columns.push({ name: colName, widthMm: colWidthMm });
      }
    } else {
      // Fallback when columns are partially missing in DXF geometry
      for (let mIdx = 0; mIdx < members.length; mIdx++) {
        const mem = members[mIdx];
        let clearSpanMm = 4200;
        const memCoord = isHorizontal ? mem.x : mem.y;

        let leftColBox: DxfBox | undefined;
        let rightColBox: DxfBox | undefined;
        for (const cb of lineCols) {
          const cCoord = isHorizontal ? cb.cx : cb.cy;
          if (isHorizontal) {
            if (cCoord <= memCoord) leftColBox = cb;
            else if (!rightColBox) rightColBox = cb;
          } else {
            if (cCoord >= memCoord) leftColBox = cb;
            else if (!rightColBox) rightColBox = cb;
          }
        }

        if (leftColBox && rightColBox) {
          const c2cMm =
            Math.abs(isHorizontal ? rightColBox.cx - leftColBox.cx : leftColBox.cy - rightColBox.cy) * unitScale;
          const w1 = leftColBox.w > 0 ? Math.round((isHorizontal ? leftColBox.w : leftColBox.h) * unitScale) : 300;
          const w2 = rightColBox.w > 0 ? Math.round((isHorizontal ? rightColBox.w : rightColBox.h) * unitScale) : 300;
          const clear = Math.round(c2cMm - (w1 + w2) / 2);
          if (clear >= 600 && clear <= 18000) {
            clearSpanMm = Math.round(clear / 25) * 25;
          }
        } else if (members.length > 1) {
          const neighbor = mIdx < members.length - 1 ? members[mIdx + 1] : members[mIdx - 1];
          const distMm = Math.hypot(neighbor.x - mem.x, neighbor.y - mem.y) * unitScale - 300;
          if (distMm >= 600 && distMm <= 18000) {
            clearSpanMm = Math.round(distMm / 25) * 25;
          }
        }

        spans.push(makeDefaultSpan(mem.exactName, clearSpanMm));
      }

      for (let cIdx = 0; cIdx <= spans.length; cIdx++) {
        let colName = `C${globalColCounter++}`;
        let colWidthMm = 300;
        const matchedCol = lineCols[cIdx];
        if (matchedCol) {
          const rawW = (isHorizontal ? matchedCol.w : matchedCol.h) * unitScale;
          if (rawW >= 150 && rawW <= 1200) {
            colWidthMm = Math.round(rawW / 10) * 10;
          }
          let bestLblDist = 900 / unitScale;
          for (const cl of colLabels) {
            const d = Math.hypot(cl.x - matchedCol.cx, cl.y - matchedCol.cy);
            if (d < bestLblDist) {
              bestLblDist = d;
              colName = cl.name;
            }
          }
        }
        columns.push({ name: colName, widthMm: colWidthMm });
      }
    }

    const firstMark = spans[0]?.spanName || members[0].exactName;
    const lastMark = spans[spans.length - 1]?.spanName || members[members.length - 1].exactName;
    const dirTag = isHorizontal ? 'H' : 'V';
    const lineId =
      spans.length > 1
        ? `${baseKey} (${firstMark}-${lastMark}) [${dirTag}]`
        : `${firstMark} [${dirTag}]`;

    // Track covered extent so geometric grid fallback doesn't duplicate named lines
    if (activeCols.length >= 2) {
      const alongs = activeCols.map((c) => (isHorizontal ? c.cx : c.cy));
      coveredRuns.push({
        isHorizontal,
        axisPerp,
        minAlong: Math.min(...alongs),
        maxAlong: Math.max(...alongs),
      });
    } else if (members.length >= 1) {
      const alongs = members.map((m) => (isHorizontal ? m.x : m.y));
      coveredRuns.push({
        isHorizontal,
        axisPerp,
        minAlong: Math.min(...alongs) - 2500 / unitScale,
        maxAlong: Math.max(...alongs) + 2500 / unitScale,
      });
    }

    beams.push({
      id: lineId,
      floorLabel: `DXF ${isHorizontal ? 'Horizontal' : 'Vertical'} Grid`,
      widthMm,
      depthMm,
      clearCoverMm: 25,
      concreteGrade: 'M25',
      steelGrade: 'Fe500',
      bottomDetailMode: 'curtailed',
      topCurtailRatio: 0.25,
      bottomCurtailRatio: 0.125,
      columns,
      spans,
    });
  }

  // Geometric fallback/completion: detect ALL unlabeled horizontal & vertical column-grid beam lines
  // connected by actual CAD beam LINE/LWPOLYLINE segments!
  const detectUnlabeledGridLines = (isHorizontal: boolean) => {
    if (validCols.length < 2) return;
    const bandRaw = 420 / unitScale;
    const clusters: Array<{ centerPerp: number; cols: DxfBox[] }> = [];

    for (const cb of validCols) {
      const pVal = isHorizontal ? cb.cy : cb.cx;
      let target = clusters.find((cl) => Math.abs(cl.centerPerp - pVal) <= bandRaw);
      if (!target) {
        target = { centerPerp: pVal, cols: [] };
        clusters.push(target);
      }
      target.cols.push(cb);
      target.centerPerp =
        target.cols.reduce((acc, item) => acc + (isHorizontal ? item.cy : item.cx), 0) / target.cols.length;
    }

    // Sort top-to-bottom for horizontal, left-to-right for vertical
    clusters.sort((a, b) => (isHorizontal ? b.centerPerp - a.centerPerp : a.centerPerp - b.centerPerp));

    let gridIdx = 1;
    const perpBeamTolRaw = 550 / unitScale;
    const coverTolRaw = 800 / unitScale;

    for (const cl of clusters) {
      // Deduplicate column boxes at same axis position
      const sorted = [...cl.cols].sort((a, b) => (isHorizontal ? a.cx - b.cx : b.cy - a.cy));
      const deduped: DxfBox[] = [];
      for (const cb of sorted) {
        const prev = deduped[deduped.length - 1];
        if (!prev || Math.abs(isHorizontal ? cb.cx - prev.cx : cb.cy - prev.cy) * unitScale > 280) {
          deduped.push(cb);
        }
      }
      if (deduped.length < 2) continue;

      // Check each consecutive bay (deduped[k], deduped[k+1]) for beam lines and non-overlap with named runs
      const connectedBays: boolean[] = [];
      for (let k = 0; k < deduped.length - 1; k++) {
        const c1 = deduped[k];
        const c2 = deduped[k + 1];
        const a1 = isHorizontal ? c1.cx : c1.cy;
        const a2 = isHorizontal ? c2.cx : c2.cy;
        const minA = Math.min(a1, a2);
        const maxA = Math.max(a1, a2);
        const midA = (minA + maxA) / 2;
        const c2cMm = (maxA - minA) * unitScale;

        if (c2cMm < 750 || c2cMm > 18000) {
          connectedBays.push(false);
          continue;
        }

        const alreadyCovered = coveredRuns.some(
          (cr) =>
            cr.isHorizontal === isHorizontal &&
            Math.abs(cr.axisPerp - cl.centerPerp) <= coverTolRaw &&
            midA >= cr.minAlong - coverTolRaw &&
            midA <= cr.maxAlong + coverTolRaw
        );
        if (alreadyCovered) {
          connectedBays.push(false);
          continue;
        }

        // Verify a CAD line runs between c1 and c2 along this grid line
        const hasBeamLine = lineEntities.some((l) => {
          const isLineSameDir = isHorizontal
            ? Math.abs(l.y2 - l.y1) * unitScale < 120
            : Math.abs(l.x2 - l.x1) * unitScale < 120;
          if (!isLineSameDir) return false;
          const linePerp = isHorizontal ? (l.y1 + l.y2) / 2 : (l.x1 + l.x2) / 2;
          if (Math.abs(linePerp - cl.centerPerp) > perpBeamTolRaw) return false;

          const la1 = Math.min(isHorizontal ? l.x1 : l.y1, isHorizontal ? l.x2 : l.y2);
          const la2 = Math.max(isHorizontal ? l.x1 : l.y1, isHorizontal ? l.x2 : l.y2);
          const overlap = Math.min(maxA, la2) - Math.max(minA, la1);
          return overlap > (maxA - minA) * 0.45;
        });

        connectedBays.push(hasBeamLine);
      }

      // Group contiguous connected bays into continuous beam lines
      let k = 0;
      while (k < connectedBays.length) {
        if (!connectedBays[k]) {
          k++;
          continue;
        }
        const startCol = k;
        while (k < connectedBays.length && connectedBays[k]) {
          k++;
        }
        const endCol = k;
        const chainCols = deduped.slice(startCol, endCol + 1);
        const prefix = isHorizontal ? 'HB' : 'VB';
        const lineNum = gridIdx++;

        const spans: BeamSpanSpec[] = [];
        for (let bIdx = 0; bIdx < chainCols.length - 1; bIdx++) {
          const cL = chainCols[bIdx];
          const cR = chainCols[bIdx + 1];
          const c2cMm = Math.abs(isHorizontal ? cR.cx - cL.cx : cL.cy - cR.cy) * unitScale;
          const w1 = cL.w > 0 ? Math.round((isHorizontal ? cL.w : cL.h) * unitScale) : 300;
          const w2 = cR.w > 0 ? Math.round((isHorizontal ? cR.w : cR.h) * unitScale) : 300;
          const rawClear = Math.round(c2cMm - (w1 + w2) / 2);
          const clearSpanMm =
            rawClear >= 600 && rawClear <= 18000 ? Math.round(rawClear / 25) * 25 : 4200;
          const suffix = bIdx === 0 ? '' : String.fromCharCode(96 + bIdx);
          spans.push(makeDefaultSpan(`${prefix}${lineNum}${suffix}`, clearSpanMm));
        }

        const columns: SupportColumnSpec[] = chainCols.map((cb) => {
          const built = buildColLabel(cb);
          const rawDim = (isHorizontal ? cb.w : cb.h) * unitScale;
          return {
            name: built.name,
            widthMm: rawDim >= 150 && rawDim <= 1200 ? Math.round(rawDim / 10) * 10 : built.widthMm,
          };
        });

        const firstMark = spans[0].spanName ?? `${prefix}${lineNum}`;
        const lastMark = spans[spans.length - 1].spanName ?? `${prefix}${lineNum}`;
        const dirTag = isHorizontal ? 'H' : 'V';

        beams.push({
          id: spans.length > 1 ? `${prefix}${lineNum} (${firstMark}-${lastMark}) [${dirTag}]` : `${firstMark} [${dirTag}]`,
          floorLabel: `DXF ${isHorizontal ? 'Horizontal' : 'Vertical'} Grid`,
          widthMm: 230,
          depthMm: 450,
          clearCoverMm: 25,
          concreteGrade: 'M25',
          steelGrade: 'Fe500',
          bottomDetailMode: 'curtailed',
          topCurtailRatio: 0.25,
          bottomCurtailRatio: 0.125,
          columns,
          spans,
        });
      }
    }
  };

  detectUnlabeledGridLines(true);
  detectUnlabeledGridLines(false);

  if (beams.length === 0) {
    return null;
  }

  const hCount = beams.filter((b) => b.floorLabel.includes('Horizontal') || b.id.includes('[H]')).length;
  const vCount = beams.filter((b) => b.floorLabel.includes('Vertical') || b.id.includes('[V]')).length;

  return {
    beams,
    notes: `Parsed ALL ${beams.length} beam lines (${hCount} Horizontal + ${vCount} Vertical, ${beams.reduce((a, b) => a + b.columns.length, 0)} total column supports) directly from DXF geometry (scale ×${unitScale}).`,
  };
}
