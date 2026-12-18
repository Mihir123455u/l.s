import type {
  BeamCalculation,
  BeamSpanSpec,
  BeamSpec,
  BbsItem,
  ConcreteGrade,
  DiaSummary,
  SpanCalculation,
  SteelGrade,
  SupportColumnSpec,
} from '../types/beam';

const TAU_BD_PLAIN_MPA: Record<ConcreteGrade, number> = {
  M20: 1.2,
  M25: 1.4,
  M30: 1.5,
  M35: 1.7,
  M40: 1.9,
};

const FY_MPA: Record<SteelGrade, number> = {
  Fe415: 415,
  Fe500: 500,
  Fe550: 550,
};

export function barAreaMm2(dia: number, count: number): number {
  return count * (Math.PI / 4) * dia * dia;
}

export function unitWeightKgPerM(dia: number): number {
  return (dia * dia) / 162.2;
}

export function roundUpTo25(mm: number): number {
  if (!Number.isFinite(mm) || mm <= 0) return 0;
  return Math.ceil(mm / 25) * 25;
}

/**
 * IS 456:2000 Cl. 26.2.1 Development Length Ld = (phi * sigma_s) / (4 * tau_bd)
 * With 60% increase in tau_bd for HYSD deformed bars in tension.
 */
export function computeDevelopmentLengthMm(
  diaMm: number,
  concreteGrade: ConcreteGrade,
  steelGrade: SteelGrade
): { ldMm: number; tauBdDeformedMpa: number } {
  const plainTau = TAU_BD_PLAIN_MPA[concreteGrade] ?? 1.4;
  const tauBdDeformedMpa = Number((plainTau * 1.6).toFixed(3));
  const fy = FY_MPA[steelGrade] ?? 500;
  const sigmaS = 0.87 * fy;
  const ldRaw = (diaMm * sigmaS) / (4 * tauBdDeformedMpa);
  return {
    ldMm: roundUpTo25(ldRaw),
    tauBdDeformedMpa,
  };
}

export function calculateBeamLS(spec: BeamSpec): BeamCalculation {
  const b = Math.max(150, Math.round(spec.widthMm));
  const D = Math.max(200, Math.round(spec.depthMm));
  const c = Math.max(15, Math.round(spec.clearCoverMm));
  const spans = spec.spans.length > 0 ? spec.spans : [SAMPLE_BEAMS[0].spans[0]];

  // Ensure columns length = spans.length + 1 and names are unique
  const columns: SupportColumnSpec[] = [];
  const usedColNames = new Set<string>();
  for (let i = 0; i <= spans.length; i++) {
    const rawCol = spec.columns[i];
    let name = rawCol?.name?.trim() || `C${i + 1}`;
    if (usedColNames.has(name)) {
      name = `${name}-${i + 1}`;
    }
    usedColNames.add(name);
    columns.push({
      name,
      widthMm: rawCol?.widthMm ?? 300,
    });
  }

  const firstSpan = spans[0];
  const effectiveDepthMm = Math.max(
    100,
    Math.round(D - c - firstSpan.stirrupDia - firstSpan.bottomThroughDia / 2)
  );

  const { ldMm: ldMainMm, tauBdDeformedMpa } = computeDevelopmentLengthMm(
    firstSpan.topThroughDia,
    spec.concreteGrade,
    spec.steelGrade
  );

  const isContinuous = spans.length > 1;
  const spanToDepthLimit = isContinuous ? 26 : 20;

  const spanCalcs: SpanCalculation[] = spans.map((sp, idx) => {
    const L = Math.max(600, Math.round(sp.clearSpanMm));
    const leftCol = columns[idx];
    const rightCol = columns[idx + 1];

    const effectiveSpanMm = Math.round(Math.min(L + effectiveDepthMm, L + (leftCol.widthMm + rightCol.widthMm) / 2));
    const lBy4Mm = roundUpTo25(L / 4);
    const lBy8Mm = roundUpTo25(L / 8);
    const lBy2Mm = Math.max(0, L - 2 * lBy4Mm);

    const topCurtailLeftMm = roundUpTo25(L * spec.topCurtailRatio);
    const topCurtailRightMm = roundUpTo25(L * spec.topCurtailRatio);
    const bottomCurtailMm = roundUpTo25(L * spec.bottomCurtailRatio);
    const bottomCurtailedBarSpanMm = roundUpTo25(Math.max(200, L - 2 * bottomCurtailMm));

    const endStirrupZoneMm = lBy4Mm;
    const midStirrupZoneMm = lBy2Mm;
    const endS = Math.max(50, sp.stirrupEndSpacingMm);
    const midS = Math.max(75, sp.stirrupMidSpacingMm);
    const endStirrupCountEachSide = Math.max(1, Math.floor((endStirrupZoneMm - 50) / endS) + 1);
    const midStirrupCount = Math.max(0, Math.floor(midStirrupZoneMm / midS) - 1);
    const totalStirrupCount = 2 * endStirrupCountEachSide + midStirrupCount;

    const astBottomMm2 = Math.round(
      barAreaMm2(sp.bottomThroughDia, sp.bottomThroughCount) +
        barAreaMm2(sp.bottomExtraDia, sp.bottomExtraCount)
    );
    const astTopLeftMm2 = Math.round(
      barAreaMm2(sp.topThroughDia, sp.topThroughCount) +
        barAreaMm2(sp.topExtraLeftDia, sp.topExtraLeftCount)
    );
    const astTopRightMm2 = Math.round(
      barAreaMm2(sp.topThroughDia, sp.topThroughCount) +
        barAreaMm2(sp.topExtraRightDia, sp.topExtraRightCount)
    );

    const ptBottomPct = Number(((astBottomMm2 / (b * effectiveDepthMm)) * 100).toFixed(2));
    const spanToEffectiveDepth = Number((effectiveSpanMm / effectiveDepthMm).toFixed(2));

    return {
      spanIndex: idx,
      leftCol,
      rightCol,
      span: sp,
      effectiveSpanMm,
      lBy4Mm,
      lBy8Mm,
      lBy2Mm,
      topCurtailLeftMm,
      topCurtailRightMm,
      bottomCurtailMm,
      bottomCurtailedBarSpanMm,
      endStirrupZoneMm,
      midStirrupZoneMm,
      endStirrupCountEachSide,
      midStirrupCount,
      totalStirrupCount,
      astBottomMm2,
      astTopLeftMm2,
      astTopRightMm2,
      ptBottomPct,
      spanToEffectiveDepth,
      spanToDepthLimit,
    };
  });

  const totalClearSpanMm = spanCalcs.reduce((acc, sc) => acc + sc.span.clearSpanMm, 0);
  const totalColWidthMm = columns.reduce((acc, col) => acc + Math.max(150, Math.round(col.widthMm)), 0);
  const totalBeamLengthMm = totalClearSpanMm + totalColWidthMm;

  // Stirrup cutting length (IS 2502)
  const coreA = Math.max(80, b - 2 * c);
  const coreB = Math.max(100, D - 2 * c);
  const stDia = Math.max(6, firstSpan.stirrupDia);
  const stirrupHookEach = 10 * stDia;
  const stirrupBendDed = 12 * stDia;
  const stirrupCuttingLengthMm = roundUpTo25(2 * (coreA + coreB) + 2 * stirrupHookEach - stirrupBendDed);

  // Side Face Reinforcement check (IS 456 Cl. 26.5.1.3: D > 750mm)
  const sideFaceRequired = D > 750;
  const sideFaceDiaMm = 12;
  const sideFaceBarsPerFace = sideFaceRequired
    ? Math.max(1, Math.ceil((0.0005 * b * D) / barAreaMm2(sideFaceDiaMm, 1)))
    : 0;

  // Build BBS for continuous beam line + columns anchorage
  const bbsItems: BbsItem[] = [];
  const maxVertReturn = Math.max(100, D - 2 * c - 2 * stDia);
  const endEmbedLeft = Math.max(100, columns[0].widthMm - c);
  const endEmbedRight = Math.max(100, columns[columns.length - 1].widthMm - c);

  // 1. Continuous Top Through Bar (T1) across entire beam line (with lap note if > 12m)
  {
    const dia = firstSpan.topThroughDia;
    const count = firstSpan.topThroughCount;
    const { ldMm } = computeDevelopmentLengthMm(dia, spec.concreteGrade, spec.steelGrade);
    const vertL = Math.min(maxVertReturn, Math.max(10 * dia, ldMm - endEmbedLeft));
    const vertR = Math.min(maxVertReturn, Math.max(10 * dia, ldMm - endEmbedRight));
    const bendDed = 2 * (2 * dia);
    const rawSpanTotal = totalBeamLengthMm - 2 * c + vertL + vertR - bendDed;
    const lapCount = rawSpanTotal > 12000 ? Math.floor((rawSpanTotal - 1) / 12000) : 0;
    const lapTotalMm = lapCount * ldMm;
    const cutLen = roundUpTo25(rawSpanTotal + lapTotalMm);
    const totalLengthM = Number(((cutLen * count) / 1000).toFixed(2));
    const uw = unitWeightKgPerM(dia);

    bbsItems.push({
      mark: 'T1',
      description: spans.length > 1 ? `Top Through Continuous (${spans.length} Spans)` : 'Top Through Bars',
      zoneLabel: lapCount > 0 ? `Full Grid + ${lapCount} Lap(s) of ${ldMm}mm` : 'Full Line + Column Ld',
      shapeType: 'u_bar',
      diaMm: dia,
      count,
      cuttingLengthMm: cutLen,
      totalLengthM,
      unitWeightKgPerM: Number(uw.toFixed(3)),
      totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
      formulaNote:
        lapCount > 0
          ? `Run(${totalBeamLengthMm - 2 * c}) + Hooks(${vertL}+${vertR}) + ${lapCount}×Lap(${ldMm}) - ${bendDed}`
          : `Run(${totalBeamLengthMm - 2 * c}) + Hooks(${vertL}+${vertR}) - 2×2d(${bendDed})`,
    });
  }

  // 2. Top Extra Bars at Each Column (Exterior = L/4 + Ld; Interior = Left L/4 + Col Width + Right L/4)
  for (let cIdx = 0; cIdx < columns.length; cIdx++) {
    const col = columns[cIdx];
    const isLeftEnd = cIdx === 0;
    const isRightEnd = cIdx === columns.length - 1;

    if (isLeftEnd) {
      const sp = spans[0];
      const sc = spanCalcs[0];
      if (sp.topExtraLeftCount > 0) {
        const dia = sp.topExtraLeftDia;
        const { ldMm } = computeDevelopmentLengthMm(dia, spec.concreteGrade, spec.steelGrade);
        const vert = Math.min(maxVertReturn, Math.max(10 * dia, ldMm - endEmbedLeft));
        const cutLen = roundUpTo25(sc.topCurtailLeftMm + endEmbedLeft + vert - 2 * dia);
        const totalLengthM = Number(((cutLen * sp.topExtraLeftCount) / 1000).toFixed(2));
        const uw = unitWeightKgPerM(dia);
        bbsItems.push({
          mark: `T2-${col.name}`,
          description: `Top Extra at ${col.name} (End Support)`,
          zoneLabel: `L/4 (${sc.topCurtailLeftMm} mm) + Ld`,
          shapeType: 'l_bar_left',
          diaMm: dia,
          count: sp.topExtraLeftCount,
          cuttingLengthMm: cutLen,
          totalLengthM,
          unitWeightKgPerM: Number(uw.toFixed(3)),
          totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
          formulaNote: `L1/4(${sc.topCurtailLeftMm}) + Embed(${endEmbedLeft}) + Hook(${vert}) - 2d`,
        });
      }
    } else if (isRightEnd) {
      const sp = spans[spans.length - 1];
      const sc = spanCalcs[spanCalcs.length - 1];
      if (sp.topExtraRightCount > 0) {
        const dia = sp.topExtraRightDia;
        const { ldMm } = computeDevelopmentLengthMm(dia, spec.concreteGrade, spec.steelGrade);
        const vert = Math.min(maxVertReturn, Math.max(10 * dia, ldMm - endEmbedRight));
        const cutLen = roundUpTo25(sc.topCurtailRightMm + endEmbedRight + vert - 2 * dia);
        const totalLengthM = Number(((cutLen * sp.topExtraRightCount) / 1000).toFixed(2));
        const uw = unitWeightKgPerM(dia);
        bbsItems.push({
          mark: `T2-${col.name}`,
          description: `Top Extra at ${col.name} (End Support)`,
          zoneLabel: `L/4 (${sc.topCurtailRightMm} mm) + Ld`,
          shapeType: 'l_bar_right',
          diaMm: dia,
          count: sp.topExtraRightCount,
          cuttingLengthMm: cutLen,
          totalLengthM,
          unitWeightKgPerM: Number(uw.toFixed(3)),
          totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
          formulaNote: `Ln/4(${sc.topCurtailRightMm}) + Embed(${endEmbedRight}) + Hook(${vert}) - 2d`,
        });
      }
    } else {
      // Interior column: spans[cIdx - 1] right extra + spans[cIdx] left extra merged into continuous hogging bar over column!
      const leftSc = spanCalcs[cIdx - 1];
      const rightSc = spanCalcs[cIdx];
      const count = Math.max(leftSc.span.topExtraRightCount, rightSc.span.topExtraLeftCount);
      const dia = Math.max(leftSc.span.topExtraRightDia, rightSc.span.topExtraLeftDia);
      if (count > 0) {
        // Standard detailing: extend max(L_left, L_right)/4 or respective L/4 into both spans
        const projLeft = Math.max(leftSc.topCurtailRightMm, rightSc.topCurtailLeftMm);
        const projRight = projLeft;
        const cutLen = roundUpTo25(projLeft + col.widthMm + projRight);
        const totalLengthM = Number(((cutLen * count) / 1000).toFixed(2));
        const uw = unitWeightKgPerM(dia);
        bbsItems.push({
          mark: `T2-${col.name}`,
          description: `Top Extra over ${col.name} (Interior Support)`,
          zoneLabel: `L/4(${projLeft}) + Col(${col.widthMm}) + L/4(${projRight})`,
          shapeType: 'straight',
          diaMm: dia,
          count,
          cuttingLengthMm: cutLen,
          totalLengthM,
          unitWeightKgPerM: Number(uw.toFixed(3)),
          totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
          formulaNote: `Max L/4(${projLeft}) × 2 + ${col.name} width(${col.widthMm})`,
        });
      }
    }
  }

  // 3. Continuous Bottom Through Bar (B1)
  {
    const dia = firstSpan.bottomThroughDia;
    const count = firstSpan.bottomThroughCount;
    const { ldMm } = computeDevelopmentLengthMm(dia, spec.concreteGrade, spec.steelGrade);
    const vertL = Math.min(maxVertReturn, Math.max(10 * dia, ldMm - endEmbedLeft));
    const vertR = Math.min(maxVertReturn, Math.max(10 * dia, ldMm - endEmbedRight));
    const bendDed = 2 * (2 * dia);
    const rawSpanTotal = totalBeamLengthMm - 2 * c + vertL + vertR - bendDed;
    const lapCount = rawSpanTotal > 12000 ? Math.floor((rawSpanTotal - 1) / 12000) : 0;
    const cutLen = roundUpTo25(rawSpanTotal + lapCount * ldMm);
    const totalLengthM = Number(((cutLen * count) / 1000).toFixed(2));
    const uw = unitWeightKgPerM(dia);

    bbsItems.push({
      mark: 'B1',
      description: spans.length > 1 ? `Bottom Through Continuous (${spans.length} Spans)` : 'Bottom Through Bars',
      zoneLabel: lapCount > 0 ? `Full Grid + ${lapCount} Lap(s) of ${ldMm}mm` : 'Full Line + Column Ld',
      shapeType: 'u_bar',
      diaMm: dia,
      count,
      cuttingLengthMm: cutLen,
      totalLengthM,
      unitWeightKgPerM: Number(uw.toFixed(3)),
      totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
      formulaNote:
        lapCount > 0
          ? `Run(${totalBeamLengthMm - 2 * c}) + Hooks(${vertL}+${vertR}) + ${lapCount}×Lap(${ldMm}) - ${bendDed}`
          : `Run(${totalBeamLengthMm - 2 * c}) + Hooks(${vertL}+${vertR}) - 2×2d(${bendDed})`,
    });
  }

  // 4. Bottom Extra / Curtailed Bars (B2) per Span at L/8
  spanCalcs.forEach((sc, idx) => {
    const sp = sc.span;
    if (sp.bottomExtraCount <= 0) return;
    const uw = unitWeightKgPerM(sp.bottomExtraDia);
    const spanTag = spans.length > 1 ? `-${sp.spanName || `S${idx + 1}`}` : '';
    const spanTitle = sp.spanName ? `${sp.spanName}` : `Span ${idx + 1}`;

    if (spec.bottomDetailMode === 'cranked') {
      const crankH = Math.max(100, D - 2 * c - 2 * stDia - sp.bottomExtraDia);
      const crankExtra = Math.round(2 * 0.414 * crankH);
      const cutLen = roundUpTo25(
        sp.clearSpanMm + (sc.leftCol.widthMm - c) + (sc.rightCol.widthMm - c) + crankExtra
      );
      const totalLengthM = Number(((cutLen * sp.bottomExtraCount) / 1000).toFixed(2));
      bbsItems.push({
        mark: `B2${spanTag}`,
        description: `Bottom Cranked Bars (${spanTitle}: ${sc.leftCol.name}-${sc.rightCol.name})`,
        zoneLabel: `Cranked at L/8 (${sc.bottomCurtailMm} mm)`,
        shapeType: 'cranked',
        diaMm: sp.bottomExtraDia,
        count: sp.bottomExtraCount,
        cuttingLengthMm: cutLen,
        totalLengthM,
        unitWeightKgPerM: Number(uw.toFixed(3)),
        totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
        formulaNote: `Span(${sp.clearSpanMm}) + Embed + 2×0.414h(${crankExtra})`,
      });
    } else {
      const cutLen = sc.bottomCurtailedBarSpanMm;
      const totalLengthM = Number(((cutLen * sp.bottomExtraCount) / 1000).toFixed(2));
      bbsItems.push({
        mark: `B2${spanTag}`,
        description: `Bottom Curtailed Extra (${spanTitle}: ${sc.leftCol.name}-${sc.rightCol.name})`,
        zoneLabel: `Cutoff at L/8 (${sc.bottomCurtailMm} mm) each face`,
        shapeType: 'straight',
        diaMm: sp.bottomExtraDia,
        count: sp.bottomExtraCount,
        cuttingLengthMm: cutLen,
        totalLengthM,
        unitWeightKgPerM: Number(uw.toFixed(3)),
        totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
        formulaNote: `L(${sp.clearSpanMm}) - 2 × L/8(${sc.bottomCurtailMm}) = ${cutLen} mm`,
      });
    }
  });

  // 5. Side Face Bars (if D > 750)
  if (sideFaceRequired && sideFaceBarsPerFace > 0) {
    const sfCount = sideFaceBarsPerFace * 2;
    const cutLen = roundUpTo25(totalBeamLengthMm - 2 * c);
    const totalLengthM = Number(((cutLen * sfCount) / 1000).toFixed(2));
    const uw = unitWeightKgPerM(sideFaceDiaMm);
    bbsItems.push({
      mark: 'SF',
      description: 'Side Face Reinforcement (D > 750mm)',
      zoneLabel: 'Both Web Faces Full Line',
      shapeType: 'side_face',
      diaMm: sideFaceDiaMm,
      count: sfCount,
      cuttingLengthMm: cutLen,
      totalLengthM,
      unitWeightKgPerM: Number(uw.toFixed(3)),
      totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
      formulaNote: `IS 456 Cl. 26.5.1.3 (${sfCount} bars total)`,
    });
  }

  // 6. Stirrups aggregated across all spans (End L/4 Zones vs Mid L/2 Zones)
  const totalEndStirrups = spanCalcs.reduce((acc, sc) => acc + sc.endStirrupCountEachSide * 2, 0);
  const totalMidStirrups = spanCalcs.reduce((acc, sc) => acc + sc.midStirrupCount, 0);

  {
    const uw = unitWeightKgPerM(stDia);
    const totalLengthM = Number(((stirrupCuttingLengthMm * totalEndStirrups) / 1000).toFixed(2));
    bbsItems.push({
      mark: 'ST-END',
      description: `${firstSpan.stirrupLegs}L Shear Stirrups (All L/4 Support Zones)`,
      zoneLabel: `${spans.length * 2} End Zones @ ${firstSpan.stirrupEndSpacingMm} c/c`,
      shapeType: 'stirrup',
      diaMm: stDia,
      count: totalEndStirrups,
      cuttingLengthMm: stirrupCuttingLengthMm,
      totalLengthM,
      unitWeightKgPerM: Number(uw.toFixed(3)),
      totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
      formulaNote: `2×(${coreA}+${coreB}) + 20d(${2 * stirrupHookEach}) - 12d(${stirrupBendDed})`,
    });
  }

  if (totalMidStirrups > 0) {
    const uw = unitWeightKgPerM(stDia);
    const totalLengthM = Number(((stirrupCuttingLengthMm * totalMidStirrups) / 1000).toFixed(2));
    bbsItems.push({
      mark: 'ST-MID',
      description: `${firstSpan.stirrupLegs}L Shear Stirrups (All L/2 Mid Zones)`,
      zoneLabel: `${spans.length} Mid Zones @ ${firstSpan.stirrupMidSpacingMm} c/c`,
      shapeType: 'stirrup',
      diaMm: stDia,
      count: totalMidStirrups,
      cuttingLengthMm: stirrupCuttingLengthMm,
      totalLengthM,
      unitWeightKgPerM: Number(uw.toFixed(3)),
      totalWeightKg: Number((totalLengthM * uw).toFixed(2)),
      formulaNote: `Same stirrup ring across central L/2 of all spans`,
    });
  }

  // Diameter Summary
  const diaMap = new Map<number, { lengthM: number; weightKg: number }>();
  for (const item of bbsItems) {
    const prev = diaMap.get(item.diaMm) ?? { lengthM: 0, weightKg: 0 };
    diaMap.set(item.diaMm, {
      lengthM: prev.lengthM + item.totalLengthM,
      weightKg: prev.weightKg + item.totalWeightKg,
    });
  }

  const diaSummary: DiaSummary[] = Array.from(diaMap.entries())
    .sort((a, b2) => a[0] - b2[0])
    .map(([diaMm, vals]) => ({
      diaMm,
      totalLengthM: Number(vals.lengthM.toFixed(2)),
      totalWeightKg: Number(vals.weightKg.toFixed(2)),
    }));

  const grandTotalWeightKg = Number(
    bbsItems.reduce((acc, item) => acc + item.totalWeightKg, 0).toFixed(2)
  );

  const fy = FY_MPA[spec.steelGrade] ?? 500;
  const astMinMm2 = Math.round((0.85 * b * effectiveDepthMm) / fy);
  const astMaxMm2 = Math.round(0.04 * b * D);

  return {
    spec: { ...spec, columns, spans },
    effectiveDepthMm,
    totalClearSpanMm,
    totalBeamLengthMm,
    spanCalcs,
    lBy4Mm: spanCalcs[0].lBy4Mm,
    lBy8Mm: spanCalcs[0].lBy8Mm,
    lBy2Mm: spanCalcs[0].lBy2Mm,
    ldMainMm,
    tauBdMpa: tauBdDeformedMpa,
    stirrupCuttingLengthMm,
    sideFaceRequired,
    sideFaceBarsPerFace,
    sideFaceDiaMm,
    astMinMm2,
    astMaxMm2,
    bbsItems,
    diaSummary,
    grandTotalWeightKg,
  };
}

function makeUniformSpan(clearSpanMm: number, overrides: Partial<BeamSpanSpec> = {}): BeamSpanSpec {
  return {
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
    stirrupEndSpacingMm: 100,
    stirrupMidSpacingMm: 175,
    ...overrides,
  };
}

export const SAMPLE_BEAMS: BeamSpec[] = [
  {
    id: 'B1 (B1–B1C)',
    floorLabel: 'Typical Floor Continuous Grid',
    widthMm: 230,
    depthMm: 450,
    clearCoverMm: 25,
    concreteGrade: 'M25',
    steelGrade: 'Fe500',
    bottomDetailMode: 'curtailed',
    topCurtailRatio: 0.25,
    bottomCurtailRatio: 0.125,
    columns: [
      { name: 'C1', widthMm: 300 },
      { name: 'C2', widthMm: 300 },
      { name: 'C3', widthMm: 300 },
      { name: 'C4', widthMm: 300 },
      { name: 'C5', widthMm: 300 },
    ],
    spans: [
      makeUniformSpan(4200, { spanName: 'B1' }),
      makeUniformSpan(4600, { spanName: 'B1A' }),
      makeUniformSpan(4200, { spanName: 'B1B' }),
      makeUniformSpan(3800, { spanName: 'B1C' }),
    ],
  },
  {
    id: 'B2 (B2–B2B)',
    floorLabel: 'Typical Floor Main Continuous',
    widthMm: 300,
    depthMm: 600,
    clearCoverMm: 25,
    concreteGrade: 'M25',
    steelGrade: 'Fe500',
    bottomDetailMode: 'curtailed',
    topCurtailRatio: 0.25,
    bottomCurtailRatio: 0.125,
    columns: [
      { name: 'C6', widthMm: 350 },
      { name: 'C7', widthMm: 350 },
      { name: 'C8', widthMm: 350 },
      { name: 'C9', widthMm: 350 },
    ],
    spans: [
      makeUniformSpan(5200, {
        spanName: 'B2',
        topThroughCount: 3,
        topExtraLeftDia: 20,
        topExtraRightDia: 20,
        bottomThroughDia: 20,
        bottomExtraDia: 16,
        stirrupMidSpacingMm: 150,
      }),
      makeUniformSpan(5600, {
        spanName: 'B2A',
        topThroughCount: 3,
        topExtraLeftDia: 20,
        topExtraRightDia: 20,
        bottomThroughDia: 20,
        bottomExtraDia: 16,
        stirrupMidSpacingMm: 150,
      }),
      makeUniformSpan(4800, {
        spanName: 'B2B',
        topThroughCount: 3,
        topExtraLeftDia: 20,
        topExtraRightDia: 20,
        bottomThroughDia: 20,
        bottomExtraDia: 16,
        stirrupMidSpacingMm: 150,
      }),
    ],
  },
];
