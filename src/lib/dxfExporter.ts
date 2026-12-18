import type { BeamCalculation } from '../types/beam';

function sanitizeDxfText(raw: string): string {
  return raw
    .replace(/[–—]/g, '-')
    .replace(/[Øø]/g, '%%c')
    .replace(/×/g, 'x')
    .replace(/[^\x20-\x7E]/g, '');
}

function dxfLine(layer: string, x1: number, y1: number, x2: number, y2: number, color?: number): string {
  const col = color !== undefined ? `62\n${color}\n` : '';
  return `0\nLINE\n8\n${layer}\n${col}10\n${x1.toFixed(2)}\n20\n${y1.toFixed(2)}\n30\n0.0\n11\n${x2.toFixed(2)}\n21\n${y2.toFixed(2)}\n31\n0.0\n`;
}

function dxfCircle(layer: string, cx: number, cy: number, r: number, color?: number): string {
  const col = color !== undefined ? `62\n${color}\n` : '';
  return `0\nCIRCLE\n8\n${layer}\n${col}10\n${cx.toFixed(2)}\n20\n${cy.toFixed(2)}\n30\n0.0\n40\n${r.toFixed(2)}\n`;
}

function dxfText(
  layer: string,
  x: number,
  y: number,
  height: number,
  text: string,
  color?: number,
  alignCenter = false
): string {
  const col = color !== undefined ? `62\n${color}\n` : '';
  const clean = sanitizeDxfText(text);
  if (alignCenter) {
    return `0\nTEXT\n8\n${layer}\n${col}10\n${x.toFixed(2)}\n20\n${y.toFixed(2)}\n30\n0.0\n40\n${height.toFixed(1)}\n1\n${clean}\n72\n1\n11\n${x.toFixed(2)}\n21\n${y.toFixed(2)}\n31\n0.0\n`;
  }
  return `0\nTEXT\n8\n${layer}\n${col}10\n${x.toFixed(2)}\n20\n${y.toFixed(2)}\n30\n0.0\n40\n${height.toFixed(1)}\n1\n${clean}\n`;
}

function dxfRect(layer: string, x: number, y: number, w: number, h: number, color?: number): string {
  return (
    dxfLine(layer, x, y, x + w, y, color) +
    dxfLine(layer, x + w, y, x + w, y + h, color) +
    dxfLine(layer, x + w, y + h, x, y + h, color) +
    dxfLine(layer, x, y + h, x, y, color)
  );
}

/** Architectural horizontal dimension line with 45-degree slash ticks (Teal color 4) */
function dxfArchDimH(
  x1: number,
  x2: number,
  y: number,
  label: string,
  subLabel?: string,
  extYStart?: number
): string {
  let out = '';
  const tick = 26;
  const mid = (x1 + x2) / 2;

  if (extYStart !== undefined) {
    const overshot = y > extYStart ? 30 : -30;
    out += dxfLine('DIMENSIONS', x1, extYStart, x1, y + overshot, 4);
    out += dxfLine('DIMENSIONS', x2, extYStart, x2, y + overshot, 4);
  }

  out += dxfLine('DIMENSIONS', x1, y, x2, y, 4);
  // 45-degree slash ticks
  out += dxfLine('DIMENSIONS', x1 - tick, y - tick, x1 + tick, y + tick, 4);
  out += dxfLine('DIMENSIONS', x2 - tick, y - tick, x2 + tick, y + tick, 4);

  out += dxfText('DIMENSIONS', mid, y + 32, 58, label, 4, true);
  if (subLabel) {
    out += dxfText('TEXT_NOTES', mid, y - 82, 55, subLabel, 7, true);
  }
  return out;
}

/** Zig-zag horizontal concrete break line */
function dxfZigZagH(cx: number, y: number, width: number): string {
  const hw = width / 2 + 35;
  const z = 18;
  const zh = 32;
  return (
    dxfLine('CONCRETE_OUTLINE', cx - hw, y, cx - z, y, 7) +
    dxfLine('CONCRETE_OUTLINE', cx - z, y, cx - z / 2, y + zh, 7) +
    dxfLine('CONCRETE_OUTLINE', cx - z / 2, y + zh, cx + z / 2, y - zh, 7) +
    dxfLine('CONCRETE_OUTLINE', cx + z / 2, y - zh, cx + z, y, 7) +
    dxfLine('CONCRETE_OUTLINE', cx + z, y, cx + hw, y, 7)
  );
}

/** Zig-zag vertical concrete break line */
function dxfZigZagV(x: number, yBot: number, yTop: number): string {
  const midY = (yBot + yTop) / 2;
  const z = 18;
  const zw = 32;
  return (
    dxfLine('CONCRETE_OUTLINE', x, yBot, x, midY - z, 7) +
    dxfLine('CONCRETE_OUTLINE', x, midY - z, x - zw, midY - z / 2, 7) +
    dxfLine('CONCRETE_OUTLINE', x - zw, midY - z / 2, x + zw, midY + z / 2, 7) +
    dxfLine('CONCRETE_OUTLINE', x + zw, midY + z / 2, x, midY + z, 7) +
    dxfLine('CONCRETE_OUTLINE', x, midY + z, x, yTop, 7)
  );
}

/** L-shaped leader line with rebar # callout */
function dxfLeader(
  xBar: number,
  yBar: number,
  yElbow: number,
  xTip: number,
  text: string,
  textOnRight: boolean
): string {
  let out = dxfLine('TEXT_NOTES', xBar, yBar, xBar, yElbow, 7);
  out += dxfLine('TEXT_NOTES', xBar, yElbow, xTip, yElbow, 7);
  const textX = textOnRight ? xTip + 24 : xTip - Math.max(240, text.length * 42);
  out += dxfText('TEXT_NOTES', textX, yElbow - 22, 54, text, 7, false);
  return out;
}

function buildBeamDxfEntities(calc: BeamCalculation, yOffset: number): string {
  const { spec, spanCalcs } = calc;
  const D = spec.depthMm;
  const b = spec.widthMm;
  const c = spec.clearCoverMm;
  const firstSp = spec.spans[0];
  const colDrop = 420;

  let entities = '';
  let cursorX = 0;

  const colBounds: Array<{ xLeft: number; xRight: number; name: string; widthMm: number }> = [];
  const spanBounds: Array<{ xLeft: number; xRight: number; idx: number }> = [];

  for (let i = 0; i < spec.columns.length; i++) {
    const col = spec.columns[i];
    const xL = cursorX;
    const xR = cursorX + col.widthMm;
    colBounds.push({ xLeft: xL, xRight: xR, name: col.name, widthMm: col.widthMm });
    cursorX = xR;

    if (i < spanCalcs.length) {
      const sp = spanCalcs[i].span;
      const sxL = cursorX;
      const sxR = cursorX + sp.clearSpanMm;
      spanBounds.push({ xLeft: sxL, xRight: sxR, idx: i });
      cursorX = sxR;
    }
  }

  const totalXEnd = cursorX;
  const xLineStart = 0;
  const xLineEnd = totalXEnd;

  // =========================================================================
  // 1. LEFT CROSS-SECTION (T-Beam / Slab + Web Drop matching Indian CAD)
  // =========================================================================
  const secX = -860 - b;
  const secY = yOffset;
  const slabH = Math.min(150, Math.round(D * 0.28));
  const webH = Math.max(100, D - slabH);
  const flangeExt = 180;

  // Continuous top of slab
  entities += dxfLine('CONCRETE_OUTLINE', secX - flangeExt, secY + D, secX + b + flangeExt, secY + D, 7);
  // Slab soffits & beam web outline
  entities += dxfLine('CONCRETE_OUTLINE', secX - flangeExt, secY + webH, secX, secY + webH, 7);
  entities += dxfLine('CONCRETE_OUTLINE', secX, secY + webH, secX, secY, 7);
  entities += dxfLine('CONCRETE_OUTLINE', secX, secY, secX + b, secY, 7);
  entities += dxfLine('CONCRETE_OUTLINE', secX + b, secY, secX + b, secY + webH, 7);
  entities += dxfLine('CONCRETE_OUTLINE', secX + b, secY + webH, secX + b + flangeExt, secY + webH, 7);
  // Slab zig-zag break lines
  entities += dxfZigZagV(secX - flangeExt, secY + webH - 55, secY + D + 55);
  entities += dxfZigZagV(secX + b + flangeExt, secY + webH - 55, secY + D + 55);

  // Stirrup ring in Blue (Color 5)
  entities += dxfRect('STIRRUPS', secX + c, secY + c, b - 2 * c, D - 2 * c, 5);

  // Rebar dots inside cross-section (Blue = Through, Green = Extra)
  const drawSecDots = (count: number, cy: number, color: number) => {
    if (count <= 0) return;
    const pad = c + 24;
    const innerW = Math.max(40, b - pad * 2);
    for (let k = 0; k < count; k++) {
      const cx = count === 1 ? secX + b / 2 : secX + pad + (k / (count - 1)) * innerW;
      entities += dxfCircle('REBAR_DOTS', cx, cy, 10, color);
    }
  };
  const topExtraMax = Math.max(firstSp.topExtraLeftCount, firstSp.topExtraRightCount);
  drawSecDots(firstSp.topThroughCount, secY + D - c - 22, 5);
  drawSecDots(topExtraMax, secY + D - c - 82, 3);
  drawSecDots(firstSp.bottomThroughCount, secY + c + 22, 5);
  drawSecDots(firstSp.bottomExtraCount, secY + c + 82, 3);

  // Vertical Slab & Web Depth Dimensions on Left
  const dimSecX = secX - flangeExt - 110;
  entities += dxfLine('DIMENSIONS', dimSecX, secY, dimSecX, secY + D, 4);
  entities += dxfLine('DIMENSIONS', dimSecX - 24, secY, dimSecX + 24, secY, 4);
  entities += dxfLine('DIMENSIONS', dimSecX - 24, secY + webH, dimSecX + 24, secY + webH, 4);
  entities += dxfLine('DIMENSIONS', dimSecX - 24, secY + D, dimSecX + 24, secY + D, 4);
  entities += dxfText('DIMENSIONS', dimSecX - 45, secY + webH + slabH / 2 - 20, 48, `${slabH}`, 4, true);
  entities += dxfText('DIMENSIONS', dimSecX - 45, secY + webH / 2 - 20, 48, `${webH}`, 4, true);

  // Width Dimension below cross-section
  entities += dxfArchDimH(secX, secX + b, secY - 140, `${b}`, undefined, secY - 15);

  // Underlined Section Label below cross-section
  const secLabel = firstSp.spanName || spec.id;
  entities += dxfText('TEXT_NOTES', secX + b / 2, secY - 390, 95, `%%u${secLabel}`, 7, true);
  entities += dxfText('TEXT_NOTES', secX + b / 2, secY - 515, 70, `(${b}x${D})`, 7, true);

  // =========================================================================
  // 2. CONTINUOUS CONCRETE BEAM & DOWNWARD-ONLY COLUMNS WITH ZIG-ZAG BREAKS
  // =========================================================================
  // Continuous Flat Top Concrete Line
  entities += dxfLine('CONCRETE_OUTLINE', xLineStart, yOffset + D, xLineEnd, yOffset + D, 7);

  // Downward Columns
  for (let i = 0; i < colBounds.length; i++) {
    const col = colBounds[i];
    const isOuterLeft = i === 0;
    const isOuterRight = i === colBounds.length - 1;

    entities += dxfLine(
      'COLUMNS',
      col.xLeft,
      isOuterLeft ? yOffset + D : yOffset,
      col.xLeft,
      yOffset - colDrop,
      7
    );
    entities += dxfLine(
      'COLUMNS',
      col.xRight,
      isOuterRight ? yOffset + D : yOffset,
      col.xRight,
      yOffset - colDrop,
      7
    );
    entities += dxfZigZagH((col.xLeft + col.xRight) / 2, yOffset - colDrop, col.widthMm);
  }

  // Span Soffits + Stirrup Cage Boundary Lines (Green)
  for (let i = 0; i < spanBounds.length; i++) {
    const sb = spanBounds[i];
    entities += dxfLine('CONCRETE_OUTLINE', sb.xLeft, yOffset, sb.xRight, yOffset, 7);
    // Green stirrup cage boundary indicator matching CAD
    const yCageTop = yOffset + D - c - 95;
    entities += dxfLine('STIRRUPS', sb.xLeft + 15, yCageTop, sb.xRight - 15, yCageTop, 3);
    entities += dxfLine('STIRRUPS', sb.xLeft + 15, yOffset, sb.xLeft + 15, yCageTop, 3);
    entities += dxfLine('STIRRUPS', sb.xRight - 15, yOffset, sb.xRight - 15, yCageTop, 3);
  }

  // =========================================================================
  // 3. REINFORCEMENT STEEL (Blue = Through Bars, Green = Extra/Curtailed)
  // =========================================================================
  const yTopThru = yOffset + D - c - 22;
  const yTopExtra = yTopThru - 62;
  const yBotThru = yOffset + c + 22;
  const yBotExtra = yBotThru + 62;

  const xBarL = xLineStart + c + 15;
  const xBarR = xLineEnd - c - 15;

  // Blue Top Through Continuous Bar (Color 5)
  entities += dxfLine('REBAR_THROUGH', xBarL, yBotThru + 45, xBarL, yTopThru, 5);
  entities += dxfLine('REBAR_THROUGH', xBarL, yTopThru, xBarR, yTopThru, 5);
  entities += dxfLine('REBAR_THROUGH', xBarR, yTopThru, xBarR, yBotThru + 45, 5);

  // Blue Bottom Through Continuous Bar (Color 5)
  entities += dxfLine('REBAR_THROUGH', xBarL + 28, yTopThru - 45, xBarL + 28, yBotThru, 5);
  entities += dxfLine('REBAR_THROUGH', xBarL + 28, yBotThru, xBarR - 28, yBotThru, 5);
  entities += dxfLine('REBAR_THROUGH', xBarR - 28, yBotThru, xBarR - 28, yTopThru - 45, 5);

  // Green Top Extra L/4 Bars with 45-degree chamfered cutoff ticks (Color 3)
  const tickLen = 36;
  for (let i = 0; i < colBounds.length; i++) {
    if (i === 0) {
      const sc = spanCalcs[0];
      if (sc.span.topExtraLeftCount > 0) {
        const xEnd = spanBounds[0].xLeft + sc.topCurtailLeftMm;
        entities += dxfLine('REBAR_EXTRA', xBarL + 48, yBotThru + 90, xBarL + 48, yTopExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xBarL + 48, yTopExtra, xEnd - tickLen, yTopExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xEnd - tickLen, yTopExtra, xEnd, yTopExtra - tickLen, 3);
      }
    } else if (i === colBounds.length - 1) {
      const sc = spanCalcs[spanCalcs.length - 1];
      const sb = spanBounds[spanBounds.length - 1];
      if (sc.span.topExtraRightCount > 0) {
        const xStart = sb.xRight - sc.topCurtailRightMm;
        entities += dxfLine('REBAR_EXTRA', xStart, yTopExtra - tickLen, xStart + tickLen, yTopExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xStart + tickLen, yTopExtra, xBarR - 48, yTopExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xBarR - 48, yTopExtra, xBarR - 48, yBotThru + 90, 3);
      }
    } else {
      const leftSc = spanCalcs[i - 1];
      const rightSc = spanCalcs[i];
      const leftSb = spanBounds[i - 1];
      const rightSb = spanBounds[i];
      if (Math.max(leftSc.span.topExtraRightCount, rightSc.span.topExtraLeftCount) > 0) {
        const xStart = leftSb.xRight - leftSc.topCurtailRightMm;
        const xEnd = rightSb.xLeft + rightSc.topCurtailLeftMm;
        entities += dxfLine('REBAR_EXTRA', xStart, yTopExtra - tickLen, xStart + tickLen, yTopExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xStart + tickLen, yTopExtra, xEnd - tickLen, yTopExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xEnd - tickLen, yTopExtra, xEnd, yTopExtra - tickLen, 3);
      }
    }
  }

  // =========================================================================
  // 4. PER-SPAN BOTTOM EXTRA (L/8), CALLOUT LEADERS, L/4 & L/8 DIMS, TITLES
  // =========================================================================
  for (let i = 0; i < spanCalcs.length; i++) {
    const sc = spanCalcs[i];
    const sb = spanBounds[i];
    const sp = sc.span;
    const spanLabel = sp.spanName || `B1${i > 0 ? String.fromCharCode(96 + i) : ''}`;
    const spanW = sb.xRight - sb.xLeft;
    const midX = (sb.xLeft + sb.xRight) / 2;

    // Green Bottom Extra Bar (L/8 cutoff with 45-degree upturned ticks)
    if (sp.bottomExtraCount > 0) {
      const xCutL = sb.xLeft + sc.bottomCurtailMm;
      const xCutR = sb.xRight - sc.bottomCurtailMm;
      if (spec.bottomDetailMode === 'cranked') {
        const crankRun = Math.min(240, D - 2 * c);
        entities += dxfLine('REBAR_EXTRA', sb.xLeft - 120, yTopExtra - 20, xCutL - crankRun, yTopExtra - 20, 3);
        entities += dxfLine('REBAR_EXTRA', xCutL - crankRun, yTopExtra - 20, xCutL, yBotExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xCutL, yBotExtra, xCutR, yBotExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xCutR, yBotExtra, xCutR + crankRun, yTopExtra - 20, 3);
        entities += dxfLine('REBAR_EXTRA', xCutR + crankRun, yTopExtra - 20, sb.xRight + 120, yTopExtra - 20, 3);
      } else {
        entities += dxfLine('REBAR_EXTRA', xCutL - tickLen, yBotExtra + tickLen, xCutL, yBotExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xCutL, yBotExtra, xCutR, yBotExtra, 3);
        entities += dxfLine('REBAR_EXTRA', xCutR, yBotExtra, xCutR + tickLen, yBotExtra + tickLen, 3);
      }
    }

    // Leader Callouts (# notation)
    const topThruLeaderX = sb.xRight - spanW * 0.19;
    entities += dxfLeader(
      topThruLeaderX,
      yTopThru,
      yOffset + D + 115,
      topThruLeaderX - 110,
      `${sp.topThroughCount}-${sp.topThroughDia}#`,
      false
    );

    if (i === 0 && sp.topExtraLeftCount > 0) {
      const lx = sb.xLeft + spanW * 0.08;
      entities += dxfLeader(
        lx,
        yTopExtra,
        yTopExtra - 135,
        lx + 95,
        `${sp.topExtraLeftCount}-${sp.topExtraLeftDia}#`,
        true
      );
    }

    if (sp.topExtraRightCount > 0) {
      const rx = sb.xRight - spanW * 0.08;
      entities += dxfLeader(
        rx,
        yTopExtra,
        yTopExtra - 135,
        rx - 95,
        `${sp.topExtraRightCount}-${sp.topExtraRightDia}#`,
        false
      );
    }

    if (sp.bottomExtraCount > 0) {
      const bx = midX + 90;
      entities += dxfLeader(
        bx,
        yBotExtra,
        yBotExtra + 135,
        bx + 90,
        `${sp.bottomExtraCount}-${sp.bottomExtraDia}#`,
        true
      );
    }

    const botThruLeaderX = midX - 90;
    entities += dxfLeader(
      botThruLeaderX,
      yBotThru,
      yOffset - 195,
      botThruLeaderX - 95,
      `${sp.bottomThroughCount}-${sp.bottomThroughDia}#`,
      false
    );

    // Top L/4 Dimensions (45-deg slash ticks, Teal color 4)
    const yDimTop = yOffset + D + 245;
    entities += dxfArchDimH(
      sb.xLeft,
      sb.xLeft + sc.topCurtailLeftMm,
      yDimTop,
      `${sc.topCurtailLeftMm}`,
      undefined,
      yOffset + D + 25
    );
    entities += dxfArchDimH(
      sb.xRight - sc.topCurtailRightMm,
      sb.xRight,
      yDimTop,
      `${sc.topCurtailRightMm}`,
      undefined,
      yOffset + D + 25
    );

    // Bottom Row 1: L/8 Cutoff Dimensions
    const yDimL8 = yOffset - 180;
    entities += dxfArchDimH(
      sb.xLeft,
      sb.xLeft + sc.bottomCurtailMm,
      yDimL8,
      `${sc.bottomCurtailMm}`,
      undefined,
      yOffset - 20
    );
    entities += dxfArchDimH(
      sb.xRight - sc.bottomCurtailMm,
      sb.xRight,
      yDimL8,
      `${sc.bottomCurtailMm}`,
      undefined,
      yOffset - 20
    );

    // Bottom Row 2: Stirrup Zones (L/4 | REST | L/4)
    const yDimSt = yOffset - 375;
    entities += dxfArchDimH(
      sb.xLeft,
      sb.xLeft + sc.endStirrupZoneMm,
      yDimSt,
      `${sc.endStirrupZoneMm}`,
      `${sp.stirrupDia}#,${sp.stirrupEndSpacingMm}`,
      yOffset - 230
    );
    entities += dxfArchDimH(
      sb.xLeft + sc.endStirrupZoneMm,
      sb.xRight - sc.endStirrupZoneMm,
      yDimSt,
      'REST',
      `${sp.stirrupDia}#,${sp.stirrupMidSpacingMm}`
    );
    entities += dxfArchDimH(
      sb.xRight - sc.endStirrupZoneMm,
      sb.xRight,
      yDimSt,
      `${sc.endStirrupZoneMm}`,
      `${sp.stirrupDia}#,${sp.stirrupEndSpacingMm}`,
      yOffset - 230
    );

    // Centered Underlined Span Name & Size Below Each Span
    entities += dxfText('TEXT_NOTES', midX, yOffset - 620, 105, `%%u${spanLabel}`, 7, true);
    entities += dxfText('TEXT_NOTES', midX, yOffset - 755, 72, `(${b}x${D})`, 7, true);
  }

  return entities;
}

function wrapDxfEntities(entities: string): string {
  return `0
SECTION
2
HEADER
9
$ACADVER
1
AC1009
9
$INSUNITS
70
4
0
ENDSEC
0
SECTION
2
ENTITIES
${entities}0
ENDSEC
0
EOF
`;
}

export function generateBeamDxf(calc: BeamCalculation): string {
  return wrapDxfEntities(buildBeamDxfEntities(calc, 0));
}

export function generateAllBeamsDxf(calcs: BeamCalculation[]): string {
  const rowStepY = 2500;
  let allEntities = '';
  calcs.forEach((calc, idx) => {
    const yOffset = (calcs.length - 1 - idx) * rowStepY;
    allEntities += buildBeamDxfEntities(calc, yOffset);
  });
  return wrapDxfEntities(allEntities);
}
