import React, { useMemo, useRef, useState } from 'react';
import { Maximize2, Moon, Sun, ZoomIn, ZoomOut } from 'lucide-react';
import type { BeamCalculation } from '../types/beam';

interface BeamLSectionCanvasProps {
  calc: BeamCalculation;
  showStirrups: boolean;
  showZoneDimensions: boolean;
  showCrossSections: boolean;
  canvasTheme: 'dark' | 'paper';
  onToggleTheme: () => void;
  svgRef: React.RefObject<SVGSVGElement | null>;
}

export const BeamLSectionCanvas: React.FC<BeamLSectionCanvasProps> = ({
  calc,
  showStirrups,
  showZoneDimensions,
  showCrossSections,
  canvasTheme,
  onToggleTheme,
  svgRef,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const { spec, spanCalcs } = calc;
  const isDark = canvasTheme === 'dark';
  const spanCount = spanCalcs.length;

  // Exact Indian AutoCAD L-Section Color Standard:
  // Through bars = Blue, Extra/Curtailed bars = Green, Dim lines = Teal/Cyan, Columns = Downward break
  const pal = isDark
    ? {
        bg: '#0B1120',
        grid: '#1E293B',
        concreteFill: '#111827',
        concreteStroke: '#E2E8F0',
        colFill: 'rgba(37, 99, 235, 0.16)',
        colStroke: '#94A3B8',
        throughBar: '#3B82F6', // Blue through bars
        extraBar: '#22C55E',   // Green extra/curtailed bars
        stirrupLine: '#22C55E',
        stirrupRing: '#3B82F6',
        dimLine: '#2DD4BF',    // Teal dimension lines
        textMain: '#F8FAFC',
        textMuted: '#94A3B8',
        leader: '#CBD5E1',
        titleBorder: '#334155',
      }
    : {
        bg: '#FFFFFF',
        grid: '#F8FAFC',
        concreteFill: '#FFFFFF',
        concreteStroke: '#0F172A',
        colFill: 'rgba(37, 99, 235, 0.05)',
        colStroke: '#0F172A',
        throughBar: '#1D4ED8', // Blue through bars (3-16#)
        extraBar: '#15803D',   // Green extra/curtailed bars (2-16#)
        stirrupLine: '#16A34A',
        stirrupRing: '#1D4ED8',
        dimLine: '#0F766E',    // Teal dimension lines
        textMain: '#0F172A',
        textMuted: '#475569',
        leader: '#0F172A',
        titleBorder: '#CBD5E1',
      };

  const geom = useMemo(() => {
    const leftSectionW = showCrossSections ? 235 : 40;
    const drawAreaLeft = leftSectionW + 30;
    const perSpanTarget = spanCount === 1 ? 660 : spanCount === 2 ? 480 : 370;
    const desiredDrawW = Math.max(760, spanCount * perSpanTarget);
    const sheetW = Math.max(1320, drawAreaLeft + desiredDrawW + 60);
    const drawAreaWidth = sheetW - drawAreaLeft - 55;

    const totalMm = calc.totalBeamLengthMm;
    const scaleX = drawAreaWidth / totalMm;

    const colRects: Array<{
      index: number;
      name: string;
      widthMm: number;
      xLeft: number;
      xRight: number;
      wPx: number;
    }> = [];

    const spanRects: Array<{
      index: number;
      xLeft: number;
      xRight: number;
      wPx: number;
      topExtraLeftEndX: number;
      topExtraRightStartX: number;
      botExtraLeftStartX: number;
      botExtraRightEndX: number;
      sc: (typeof spanCalcs)[number];
    }> = [];

    let cursorX = drawAreaLeft;
    for (let i = 0; i < spec.columns.length; i++) {
      const col = spec.columns[i];
      const wPx = Math.max(32, col.widthMm * scaleX);
      colRects.push({
        index: i,
        name: col.name,
        widthMm: col.widthMm,
        xLeft: cursorX,
        xRight: cursorX + wPx,
        wPx,
      });
      cursorX += wPx;

      if (i < spanCalcs.length) {
        const sc = spanCalcs[i];
        const sPx = Math.max(185, sc.span.clearSpanMm * scaleX);
        const xLeft = cursorX;
        const xRight = cursorX + sPx;

        spanRects.push({
          index: i,
          xLeft,
          xRight,
          wPx: sPx,
          topExtraLeftEndX: xLeft + sPx * spec.topCurtailRatio,
          topExtraRightStartX: xRight - sPx * spec.topCurtailRatio,
          botExtraLeftStartX: xLeft + sPx * spec.bottomCurtailRatio,
          botExtraRightEndX: xRight - sPx * spec.bottomCurtailRatio,
          sc,
        });
        cursorX = xRight;
      }
    }

    const beamTop = 165;
    const beamH = Math.max(170, Math.min(220, (spec.depthMm / 750) * 195));
    const beamBot = beamTop + beamH;

    const topThruY = beamTop + 16;
    const topExtraY = beamTop + 34;
    const botThruY = beamBot - 16;
    const botExtraY = beamBot - 34;

    const xLineStart = colRects[0].xLeft;
    const xLineEnd = colRects[colRects.length - 1].xRight;

    return {
      sheetW,
      drawAreaLeft,
      colRects,
      spanRects,
      beamTop,
      beamBot,
      beamH,
      topThruY,
      topExtraY,
      botThruY,
      botExtraY,
      xLineStart,
      xLineEnd,
    };
  }, [calc, spec, spanCalcs, spanCount, showCrossSections]);

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!dragging) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handleMouseUp = () => setDragging(false);
  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Architectural 45-degree CAD dimension line with slash ticks
  const renderCadDim = (
    x1: number,
    x2: number,
    y: number,
    label: string,
    subLabel?: string,
    extYStart?: number
  ) => {
    const mid = (x1 + x2) / 2;
    return (
      <g>
        {extYStart !== undefined && (
          <>
            <line x1={x1} y1={extYStart} x2={x1} y2={y + (y < extYStart ? -8 : 8)} stroke={pal.dimLine} strokeWidth="0.9" />
            <line x1={x2} y1={extYStart} x2={x2} y2={y + (y < extYStart ? -8 : 8)} stroke={pal.dimLine} strokeWidth="0.9" />
          </>
        )}
        <line x1={x1} y1={y} x2={x2} y2={y} stroke={pal.dimLine} strokeWidth="1.1" />
        {/* 45 deg architectural ticks */}
        <line x1={x1 - 4} y1={y + 4} x2={x1 + 4} y2={y - 4} stroke={pal.dimLine} strokeWidth="1.4" />
        <line x1={x2 - 4} y1={y + 4} x2={x2 + 4} y2={y - 4} stroke={pal.dimLine} strokeWidth="1.4" />
        <text
          x={mid}
          y={y - 6}
          textAnchor="middle"
          fill={pal.dimLine}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          {label}
        </text>
        {subLabel && (
          <text
            x={mid}
            y={y + 14}
            textAnchor="middle"
            fill={pal.textMain}
            fontSize="11"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="500"
          >
            {subLabel}
          </text>
        )}
      </g>
    );
  };

  // Zig-zag concrete break symbol
  const renderZigZagH = (cx: number, y: number, w: number) => {
    const hw = w / 2;
    return (
      <path
        d={`M ${cx - hw - 6} ${y} L ${cx - 4} ${y} L ${cx - 2} ${y - 5} L ${cx + 2} ${y + 5} L ${cx + 4} ${y} L ${cx + hw + 6} ${y}`}
        fill="none"
        stroke={pal.concreteStroke}
        strokeWidth="1.3"
      />
    );
  };

  const firstSp = spec.spans[0];
  const minSvgPxWidth = spanCount > 2 ? Math.min(2200, geom.sheetW) : undefined;
  const colDrop = 74;

  // Cross-section dots helper
  const renderSectionDots = (
    cx: number,
    cy: number,
    w: number,
    h: number,
    topThru: number,
    topExtra: number,
    botThru: number,
    botExtra: number
  ) => {
    const pad = 10;
    const innerW = w - pad * 2;
    const dots: React.ReactNode[] = [];
    const drawRow = (count: number, y: number, color: string, keyPrefix: string) => {
      if (count <= 0) return;
      for (let i = 0; i < count; i++) {
        const x = count === 1 ? cx + w / 2 : cx + pad + (i / (count - 1)) * innerW;
        dots.push(<circle key={`${keyPrefix}-${i}`} cx={x} cy={y} r={3.5} fill={color} />);
      }
    };
    drawRow(topThru, cy + pad, pal.throughBar, 'tt');
    drawRow(topExtra, cy + pad + 18, pal.extraBar, 'te');
    drawRow(botThru, cy + h - pad, pal.throughBar, 'bt');
    drawRow(botExtra, cy + h - pad - 18, pal.extraBar, 'be');
    return dots;
  };

  return (
    <div className="relative flex flex-col border border-slate-200 bg-white rounded-lg overflow-hidden">
      {/* Viewport Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
          <span className="font-semibold text-slate-900">
            Beam L-Section ({spanCount} {spanCount === 1 ? 'Span' : 'Spans'} · {spec.columns.length} Columns)
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {spec.id} ({spec.widthMm}×{spec.depthMm})
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-teal-800 font-medium">
            L/4 = {calc.lBy4Mm}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-emerald-700 font-medium">
            L/8 = {calc.lBy8Mm}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {hoveredBar && (
            <span className="mr-2 text-xs font-mono text-blue-700 bg-blue-50 px-2 py-1 rounded">
              {hoveredBar}
            </span>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded transition-colors"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded transition-colors"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/60 rounded transition-colors flex items-center gap-1"
            title="Fit Drawing"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Fit</span>
          </button>
          <div className="w-px h-4 bg-slate-300 mx-1" />
          <button
            type="button"
            onClick={onToggleTheme}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/60 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Paper Sheet' : 'CAD Dark'}</span>
          </button>
        </div>
      </div>

      {/* Interactive SVG CAD Drawing */}
      <div className="relative w-full overflow-x-auto" style={{ backgroundColor: pal.bg }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${geom.sheetW} 620`}
          style={minSvgPxWidth ? { minWidth: `${minSvgPxWidth}px` } : undefined}
          className={`w-full h-auto block select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect width={geom.sheetW} height="620" fill={pal.bg} />

          <g
            transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
            style={{ transformOrigin: `${geom.sheetW / 2}px 310px` }}
          >
            {/* LEFT CROSS-SECTION (T-Beam / Rectangular Section matching CAD format) */}
            {showCrossSections && (() => {
              const secW = 58;
              const secH = geom.beamH;
              const secX = 115;
              const secY = geom.beamTop;
              const slabH = Math.round(secH * 0.22);
              const webH = secH - slabH;
              const topExtraMax = Math.max(firstSp.topExtraLeftCount, firstSp.topExtraRightCount);
              return (
                <g>
                  {/* Slab flanges with zig-zag breaks */}
                  <path
                    d={`M ${secX - 38} ${secY} L ${secX + secW + 38} ${secY}
                        M ${secX - 38} ${secY + slabH} L ${secX} ${secY + slabH} L ${secX} ${secY + secH} L ${secX + secW} ${secY + secH} L ${secX + secW} ${secY + slabH} L ${secX + secW + 38} ${secY + slabH}`}
                    fill="none"
                    stroke={pal.concreteStroke}
                    strokeWidth="1.5"
                  />
                  {/* Left & Right slab zig-zag breaks */}
                  <path
                    d={`M ${secX - 38} ${secY - 12} L ${secX - 38} ${secY + 8} L ${secX - 44} ${secY + 12} L ${secX - 32} ${secY + 16} L ${secX - 38} ${secY + 20} L ${secX - 38} ${secY + slabH + 12}`}
                    fill="none"
                    stroke={pal.concreteStroke}
                    strokeWidth="1.2"
                  />
                  <path
                    d={`M ${secX + secW + 38} ${secY - 12} L ${secX + secW + 38} ${secY + 8} L ${secX + secW + 32} ${secY + 12} L ${secX + secW + 44} ${secY + 16} L ${secX + secW + 38} ${secY + 20} L ${secX + secW + 38} ${secY + slabH + 12}`}
                    fill="none"
                    stroke={pal.concreteStroke}
                    strokeWidth="1.2"
                  />
                  {/* Stirrup Ring in Blue */}
                  <rect
                    x={secX + 6}
                    y={secY + 6}
                    width={secW - 12}
                    height={secH - 12}
                    rx="2"
                    fill="none"
                    stroke={pal.stirrupRing}
                    strokeWidth="1.7"
                  />
                  {/* Rebar Dots (Blue = Thru, Green = Extra) */}
                  {renderSectionDots(
                    secX + 4,
                    secY + 4,
                    secW - 8,
                    secH - 8,
                    firstSp.topThroughCount,
                    topExtraMax,
                    firstSp.bottomThroughCount,
                    firstSp.bottomExtraCount
                  )}

                  {/* Vertical Depth Dimensions (Slab 150 + Web Drop) */}
                  <line x1={secX - 64} y1={secY} x2={secX - 64} y2={secY + secH} stroke={pal.dimLine} strokeWidth="1" />
                  <line x1={secX - 70} y1={secY} x2={secX - 58} y2={secY} stroke={pal.dimLine} strokeWidth="1" />
                  <line x1={secX - 70} y1={secY + slabH} x2={secX - 58} y2={secY + slabH} stroke={pal.dimLine} strokeWidth="1" />
                  <line x1={secX - 70} y1={secY + secH} x2={secX - 58} y2={secY + secH} stroke={pal.dimLine} strokeWidth="1" />
                  <text
                    x={secX - 72}
                    y={secY + slabH / 2 + 4}
                    textAnchor="middle"
                    fill={pal.dimLine}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    transform={`rotate(-90, ${secX - 72}, ${secY + slabH / 2 + 4})`}
                  >
                    150
                  </text>
                  <text
                    x={secX - 72}
                    y={secY + slabH + webH / 2 + 4}
                    textAnchor="middle"
                    fill={pal.dimLine}
                    fontSize="10.5"
                    fontFamily="JetBrains Mono, monospace"
                    transform={`rotate(-90, ${secX - 72}, ${secY + slabH + webH / 2 + 4})`}
                  >
                    {Math.max(150, spec.depthMm - 150)}
                  </text>

                  {/* Width dimension below cross-section */}
                  {renderCadDim(secX, secX + secW, secY + secH + 26, `${spec.widthMm}`, undefined, secY + secH + 4)}

                  {/* Underlined Section Label */}
                  <text
                    x={secX + secW / 2}
                    y={secY + secH + 62}
                    textAnchor="middle"
                    fill={pal.textMain}
                    fontSize="18"
                    fontWeight="700"
                    textDecoration="underline"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {firstSp.spanName || spec.id}
                  </text>
                  <text
                    x={secX + secW / 2}
                    y={secY + secH + 82}
                    textAnchor="middle"
                    fill={pal.textMain}
                    fontSize="13.5"
                    fontFamily="DM Sans, sans-serif"
                  >
                    ({spec.widthMm}x{spec.depthMm})
                  </text>
                </g>
              );
            })()}

            {/* CONTINUOUS CONCRETE BEAM & DOWNWARD COLUMNS WITH BREAK LINES */}
            {/* Continuous Flat Top Concrete Line */}
            <line
              x1={geom.xLineStart}
              y1={geom.beamTop}
              x2={geom.xLineEnd}
              y2={geom.beamTop}
              stroke={pal.concreteStroke}
              strokeWidth="1.6"
            />

            {/* Downward Columns (extending ONLY below beam soffit with break line) */}
            {geom.colRects.map((col, cIdx) => {
              const isOuterLeft = cIdx === 0;
              const isOuterRight = cIdx === geom.colRects.length - 1;
              return (
                <g
                  key={`col-${col.index}`}
                  onMouseEnter={() => setHoveredBar(`Column ${col.name}: ${col.widthMm} mm`)}
                  onMouseLeave={() => setHoveredBar(null)}
                >
                  <rect
                    x={col.xLeft}
                    y={geom.beamBot}
                    width={col.wPx}
                    height={colDrop}
                    fill={pal.colFill}
                  />
                  {/* Outer column side goes up to beamTop; inner sides start at beamBot */}
                  <line
                    x1={col.xLeft}
                    y1={isOuterLeft ? geom.beamTop : geom.beamBot}
                    x2={col.xLeft}
                    y2={geom.beamBot + colDrop}
                    stroke={pal.colStroke}
                    strokeWidth="1.5"
                  />
                  <line
                    x1={col.xRight}
                    y1={isOuterRight ? geom.beamTop : geom.beamBot}
                    x2={col.xRight}
                    y2={geom.beamBot + colDrop}
                    stroke={pal.colStroke}
                    strokeWidth="1.5"
                  />
                  {renderZigZagH(col.xLeft + col.wPx / 2, geom.beamBot + colDrop, col.wPx)}
                </g>
              );
            })}

            {/* Span Soffit Lines & Stirrup Zone Vertical Brackets (Green lines as in CAD) */}
            {geom.spanRects.map((sr) => (
              <g key={`soffit-${sr.index}`}>
                <line
                  x1={sr.xLeft}
                  y1={geom.beamBot}
                  x2={sr.xRight}
                  y2={geom.beamBot}
                  stroke={pal.concreteStroke}
                  strokeWidth="1.6"
                />
                {showStirrups && (
                  <>
                    {/* Stirrup cage boundary lines inside span */}
                    <line
                      x1={sr.xLeft + 2}
                      y1={geom.topExtraY + 12}
                      x2={sr.xRight - 2}
                      y2={geom.topExtraY + 12}
                      stroke={pal.stirrupLine}
                      strokeWidth="1"
                    />
                    <line
                      x1={sr.xLeft + 2}
                      y1={geom.topExtraY + 12}
                      x2={sr.xLeft + 2}
                      y2={geom.beamBot}
                      stroke={pal.stirrupLine}
                      strokeWidth="1"
                    />
                    <line
                      x1={sr.xRight - 2}
                      y1={geom.topExtraY + 12}
                      x2={sr.xRight - 2}
                      y2={geom.beamBot}
                      stroke={pal.stirrupLine}
                      strokeWidth="1"
                    />
                  </>
                )}
              </g>
            ))}

            {/* BLUE TOP THROUGH BARS */}
            <path
              d={`
                M ${geom.xLineStart + 10} ${geom.botThruY - 12}
                L ${geom.xLineStart + 10} ${geom.topThruY}
                L ${geom.xLineEnd - 10} ${geom.topThruY}
                L ${geom.xLineEnd - 10} ${geom.botThruY - 12}
              `}
              fill="none"
              stroke={pal.throughBar}
              strokeWidth="2.4"
              strokeLinejoin="round"
              onMouseEnter={() =>
                setHoveredBar(`Top Through: ${firstSp.topThroughCount}-${firstSp.topThroughDia}# (Blue Continuous)`)
              }
              onMouseLeave={() => setHoveredBar(null)}
            />

            {/* BLUE BOTTOM THROUGH BARS */}
            <path
              d={`
                M ${geom.xLineStart + 16} ${geom.topThruY + 14}
                L ${geom.xLineStart + 16} ${geom.botThruY}
                L ${geom.xLineEnd - 16} ${geom.botThruY}
                L ${geom.xLineEnd - 16} ${geom.topThruY + 14}
              `}
              fill="none"
              stroke={pal.throughBar}
              strokeWidth="2.4"
              strokeLinejoin="round"
              onMouseEnter={() =>
                setHoveredBar(`Bottom Through: ${firstSp.bottomThroughCount}-${firstSp.bottomThroughDia}# (Blue Continuous)`)
              }
              onMouseLeave={() => setHoveredBar(null)}
            />

            {/* GREEN TOP EXTRA BARS (L/4 with 45-deg chamfered ends matching CAD) */}
            {geom.colRects.map((col, cIdx) => {
              const isFirst = cIdx === 0;
              const isLast = cIdx === geom.colRects.length - 1;

              if (isFirst) {
                const sr = geom.spanRects[0];
                if (sr.sc.span.topExtraLeftCount <= 0) return null;
                return (
                  <g
                    key={`top-ext-${cIdx}`}
                    onMouseEnter={() =>
                      setHoveredBar(`Top Extra ${col.name}: ${sr.sc.span.topExtraLeftCount}-${sr.sc.span.topExtraLeftDia}# (L/4=${sr.sc.topCurtailLeftMm})`)
                    }
                    onMouseLeave={() => setHoveredBar(null)}
                  >
                    <path
                      d={`
                        M ${col.xLeft + 22} ${geom.botThruY - 26}
                        L ${col.xLeft + 22} ${geom.topExtraY}
                        L ${sr.topExtraLeftEndX - 6} ${geom.topExtraY}
                        L ${sr.topExtraLeftEndX} ${geom.topExtraY + 7}
                      `}
                      fill="none"
                      stroke={pal.extraBar}
                      strokeWidth="2.3"
                    />
                  </g>
                );
              }

              if (isLast) {
                const sr = geom.spanRects[geom.spanRects.length - 1];
                if (sr.sc.span.topExtraRightCount <= 0) return null;
                return (
                  <g
                    key={`top-ext-${cIdx}`}
                    onMouseEnter={() =>
                      setHoveredBar(`Top Extra ${col.name}: ${sr.sc.span.topExtraRightCount}-${sr.sc.span.topExtraRightDia}# (L/4=${sr.sc.topCurtailRightMm})`)
                    }
                    onMouseLeave={() => setHoveredBar(null)}
                  >
                    <path
                      d={`
                        M ${sr.topExtraRightStartX} ${geom.topExtraY + 7}
                        L ${sr.topExtraRightStartX + 6} ${geom.topExtraY}
                        L ${col.xRight - 22} ${geom.topExtraY}
                        L ${col.xRight - 22} ${geom.botThruY - 26}
                      `}
                      fill="none"
                      stroke={pal.extraBar}
                      strokeWidth="2.3"
                    />
                  </g>
                );
              }

              const leftSr = geom.spanRects[cIdx - 1];
              const rightSr = geom.spanRects[cIdx];
              const cnt = Math.max(leftSr.sc.span.topExtraRightCount, rightSr.sc.span.topExtraLeftCount);
              const dia = Math.max(leftSr.sc.span.topExtraRightDia, rightSr.sc.span.topExtraLeftDia);
              if (cnt <= 0) return null;

              return (
                <g
                  key={`top-ext-${cIdx}`}
                  onMouseEnter={() =>
                    setHoveredBar(`Top Extra over ${col.name}: ${cnt}-${dia}# (L/4=${leftSr.sc.topCurtailRightMm} + Col + ${rightSr.sc.topCurtailLeftMm})`)
                  }
                  onMouseLeave={() => setHoveredBar(null)}
                >
                  <path
                    d={`
                      M ${leftSr.topExtraRightStartX} ${geom.topExtraY + 7}
                      L ${leftSr.topExtraRightStartX + 6} ${geom.topExtraY}
                      L ${rightSr.topExtraLeftEndX - 6} ${geom.topExtraY}
                      L ${rightSr.topExtraLeftEndX} ${geom.topExtraY + 7}
                    `}
                    fill="none"
                    stroke={pal.extraBar}
                    strokeWidth="2.3"
                  />
                </g>
              );
            })}

            {/* GREEN BOTTOM EXTRA / CURTAILED BARS (L/8 with 45-deg upturned ticks) */}
            {geom.spanRects.map((sr) => {
              const sp = sr.sc.span;
              if (sp.bottomExtraCount <= 0) return null;
              return (
                <g
                  key={`bot-ext-${sr.index}`}
                  onMouseEnter={() =>
                    setHoveredBar(`${sp.spanName || `Span ${sr.index + 1}`} Bottom Extra: ${sp.bottomExtraCount}-${sp.bottomExtraDia}# (L/8=${sr.sc.bottomCurtailMm})`)
                  }
                  onMouseLeave={() => setHoveredBar(null)}
                >
                  {spec.bottomDetailMode === 'cranked' ? (
                    <path
                      d={`
                        M ${sr.xLeft - 10} ${geom.topExtraY + 4}
                        L ${sr.botExtraLeftStartX - 28} ${geom.topExtraY + 4}
                        L ${sr.botExtraLeftStartX} ${geom.botExtraY}
                        L ${sr.botExtraRightEndX} ${geom.botExtraY}
                        L ${sr.botExtraRightEndX + 28} ${geom.topExtraY + 4}
                        L ${sr.xRight + 10} ${geom.topExtraY + 4}
                      `}
                      fill="none"
                      stroke={pal.extraBar}
                      strokeWidth="2.3"
                    />
                  ) : (
                    <path
                      d={`
                        M ${sr.botExtraLeftStartX - 5} ${geom.botExtraY - 7}
                        L ${sr.botExtraLeftStartX} ${geom.botExtraY}
                        L ${sr.botExtraRightEndX} ${geom.botExtraY}
                        L ${sr.botExtraRightEndX + 5} ${geom.botExtraY - 7}
                      `}
                      fill="none"
                      stroke={pal.extraBar}
                      strokeWidth="2.3"
                    />
                  )}
                </g>
              );
            })}

            {/* LEADER CALLOUTS (# NOTATION) & DIMENSION LINES FOR EVERY SPAN */}
            {geom.spanRects.map((sr) => {
              const sc = sr.sc;
              const sp = sc.span;
              const midX = (sr.xLeft + sr.xRight) / 2;
              const topLeaderX = sr.xRight - sr.wPx * 0.18;
              const botLeaderX = midX - 22;
              const botExtraLeaderX = midX + 22;

              return (
                <g key={`labels-${sr.index}`}>
                  {/* Top Through Leader (e.g. 3-16#) */}
                  <polyline
                    points={`${topLeaderX},${geom.topThruY} ${topLeaderX},${geom.beamTop - 32} ${topLeaderX - 24},${geom.beamTop - 32}`}
                    fill="none"
                    stroke={pal.leader}
                    strokeWidth="1.1"
                  />
                  <text
                    x={topLeaderX - 28}
                    y={geom.beamTop - 28}
                    textAnchor="end"
                    fill={pal.textMain}
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {sp.topThroughCount}-{sp.topThroughDia}#
                  </text>

                  {/* Top Extra Left Leader (Span 1) */}
                  {sr.index === 0 && sp.topExtraLeftCount > 0 && (
                    <>
                      <polyline
                        points={`${sr.xLeft + sr.wPx * 0.08},${geom.topExtraY} ${sr.xLeft + sr.wPx * 0.08},${geom.topExtraY + 34} ${sr.xLeft + sr.wPx * 0.08 + 18},${geom.topExtraY + 34}`}
                        fill="none"
                        stroke={pal.leader}
                        strokeWidth="1.1"
                      />
                      <text
                        x={sr.xLeft + sr.wPx * 0.08 + 22}
                        y={geom.topExtraY + 38}
                        textAnchor="start"
                        fill={pal.textMain}
                        fontSize="12"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="600"
                      >
                        {sp.topExtraLeftCount}-{sp.topExtraLeftDia}#
                      </text>
                    </>
                  )}

                  {/* Top Extra Right Leader */}
                  {sp.topExtraRightCount > 0 && (
                    <>
                      <polyline
                        points={`${sr.xRight - sr.wPx * 0.08},${geom.topExtraY} ${sr.xRight - sr.wPx * 0.08},${geom.topExtraY + 34} ${sr.xRight - sr.wPx * 0.08 - 18},${geom.topExtraY + 34}`}
                        fill="none"
                        stroke={pal.leader}
                        strokeWidth="1.1"
                      />
                      <text
                        x={sr.xRight - sr.wPx * 0.08 - 22}
                        y={geom.topExtraY + 38}
                        textAnchor="end"
                        fill={pal.textMain}
                        fontSize="12"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="600"
                      >
                        {sp.topExtraRightCount}-{sp.topExtraRightDia}#
                      </text>
                    </>
                  )}

                  {/* Bottom Extra Leader (e.g. 2-16#) */}
                  {sp.bottomExtraCount > 0 && (
                    <>
                      <polyline
                        points={`${botExtraLeaderX},${geom.botExtraY} ${botExtraLeaderX},${geom.botExtraY - 30} ${botExtraLeaderX + 18},${geom.botExtraY - 30}`}
                        fill="none"
                        stroke={pal.leader}
                        strokeWidth="1.1"
                      />
                      <text
                        x={botExtraLeaderX + 22}
                        y={geom.botExtraY - 26}
                        textAnchor="start"
                        fill={pal.textMain}
                        fontSize="12"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="600"
                      >
                        {sp.bottomExtraCount}-{sp.bottomExtraDia}#
                      </text>
                    </>
                  )}

                  {/* Bottom Through Leader (e.g. 3-16#) */}
                  <polyline
                    points={`${botLeaderX},${geom.botThruY} ${botLeaderX},${geom.beamBot + 42} ${botLeaderX - 18},${geom.beamBot + 42}`}
                    fill="none"
                    stroke={pal.leader}
                    strokeWidth="1.1"
                  />
                  <text
                    x={botLeaderX - 22}
                    y={geom.beamBot + 46}
                    textAnchor="end"
                    fill={pal.textMain}
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {sp.bottomThroughCount}-{sp.bottomThroughDia}#
                  </text>

                  {/* Top L/4 Dimensions */}
                  {showZoneDimensions && (
                    <>
                      {renderCadDim(
                        sr.xLeft,
                        sr.topExtraLeftEndX,
                        geom.beamTop - 52,
                        `${sc.topCurtailLeftMm}`,
                        undefined,
                        geom.beamTop - 6
                      )}
                      {renderCadDim(
                        sr.topExtraRightStartX,
                        sr.xRight,
                        geom.beamTop - 52,
                        `${sc.topCurtailRightMm}`,
                        undefined,
                        geom.beamTop - 6
                      )}

                      {/* Bottom Row 1: L/8 Cutoff Dimensions */}
                      {renderCadDim(
                        sr.xLeft,
                        sr.botExtraLeftStartX,
                        geom.beamBot + 36,
                        `${sc.bottomCurtailMm}`,
                        undefined,
                        geom.beamBot + 4
                      )}
                      {renderCadDim(
                        sr.botExtraRightEndX,
                        sr.xRight,
                        geom.beamBot + 36,
                        `${sc.bottomCurtailMm}`,
                        undefined,
                        geom.beamBot + 4
                      )}

                      {/* Bottom Row 2: Stirrup Spacing Zones (L/4 | REST | L/4) */}
                      {renderCadDim(
                        sr.xLeft,
                        sr.topExtraLeftEndX,
                        geom.beamBot + 72,
                        `${sc.endStirrupZoneMm}`,
                        `${sp.stirrupDia}#,${sp.stirrupEndSpacingMm}`,
                        geom.beamBot + 48
                      )}
                      {renderCadDim(
                        sr.topExtraLeftEndX,
                        sr.topExtraRightStartX,
                        geom.beamBot + 72,
                        'REST',
                        `${sp.stirrupDia}#,${sp.stirrupMidSpacingMm}`
                      )}
                      {renderCadDim(
                        sr.topExtraRightStartX,
                        sr.xRight,
                        geom.beamBot + 72,
                        `${sc.endStirrupZoneMm}`,
                        `${sp.stirrupDia}#,${sp.stirrupEndSpacingMm}`,
                        geom.beamBot + 48
                      )}
                    </>
                  )}

                  {/* Span Underlined Name & Size Below */}
                  <text
                    x={midX}
                    y={geom.beamBot + 122}
                    textAnchor="middle"
                    fill={pal.textMain}
                    fontSize="18"
                    fontWeight="700"
                    textDecoration="underline"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {sp.spanName || `B1`}
                  </text>
                  <text
                    x={midX}
                    y={geom.beamBot + 142}
                    textAnchor="middle"
                    fill={pal.textMain}
                    fontSize="13.5"
                    fontFamily="DM Sans, sans-serif"
                  >
                    ({spec.widthMm}x{spec.depthMm})
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Legend Strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <span className="w-4 h-0.5 bg-blue-700 inline-block" />
          <span>Through Bars (Top &amp; Bottom)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-0.5 bg-green-700 inline-block" />
          <span>Extra / Curtailed Bars (L/4 Top, L/8 Bot)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-0.5 bg-teal-700 inline-block" />
          <span>L/4, L/8 &amp; Stirrup Zone Dimensions (REST = L/2)</span>
        </div>
      </div>
    </div>
  );
};
