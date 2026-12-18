export type ConcreteGrade = 'M20' | 'M25' | 'M30' | 'M35' | 'M40';
export type SteelGrade = 'Fe415' | 'Fe500' | 'Fe550';
export type BottomDetailMode = 'curtailed' | 'cranked';

export interface SupportColumnSpec {
  name: string;
  widthMm: number;
}

export interface BeamSpanSpec {
  spanName?: string;
  clearSpanMm: number;
  topThroughCount: number;
  topThroughDia: number;
  topExtraLeftCount: number;
  topExtraLeftDia: number;
  topExtraRightCount: number;
  topExtraRightDia: number;
  bottomThroughCount: number;
  bottomThroughDia: number;
  bottomExtraCount: number;
  bottomExtraDia: number;
  stirrupDia: number;
  stirrupLegs: number;
  stirrupEndSpacingMm: number;
  stirrupMidSpacingMm: number;
}

export interface BeamSpec {
  id: string;
  floorLabel: string;
  widthMm: number;
  depthMm: number;
  clearCoverMm: number;
  concreteGrade: ConcreteGrade;
  steelGrade: SteelGrade;
  bottomDetailMode: BottomDetailMode;
  topCurtailRatio: number; // default 0.25 (L/4)
  bottomCurtailRatio: number; // default 0.125 (L/8)
  columns: SupportColumnSpec[]; // length = spans.length + 1
  spans: BeamSpanSpec[];
}

export interface SpanCalculation {
  spanIndex: number;
  leftCol: SupportColumnSpec;
  rightCol: SupportColumnSpec;
  span: BeamSpanSpec;
  effectiveSpanMm: number;
  lBy4Mm: number;
  lBy8Mm: number;
  lBy2Mm: number;
  topCurtailLeftMm: number;
  topCurtailRightMm: number;
  bottomCurtailMm: number;
  bottomCurtailedBarSpanMm: number;
  endStirrupZoneMm: number;
  midStirrupZoneMm: number;
  endStirrupCountEachSide: number;
  midStirrupCount: number;
  totalStirrupCount: number;
  astBottomMm2: number;
  astTopLeftMm2: number;
  astTopRightMm2: number;
  ptBottomPct: number;
  spanToEffectiveDepth: number;
  spanToDepthLimit: number;
}

export interface BbsItem {
  mark: string;
  description: string;
  zoneLabel: string;
  shapeType: 'u_bar' | 'l_bar_left' | 'l_bar_right' | 'straight' | 'cranked' | 'stirrup' | 'side_face';
  diaMm: number;
  count: number;
  cuttingLengthMm: number;
  totalLengthM: number;
  unitWeightKgPerM: number;
  totalWeightKg: number;
  formulaNote: string;
}

export interface DiaSummary {
  diaMm: number;
  totalLengthM: number;
  totalWeightKg: number;
}

export interface BeamCalculation {
  spec: BeamSpec;
  effectiveDepthMm: number;
  totalClearSpanMm: number;
  totalBeamLengthMm: number;
  spanCalcs: SpanCalculation[];
  // Primary / governing values (or Span 1 for quick summary)
  lBy4Mm: number;
  lBy8Mm: number;
  lBy2Mm: number;
  ldMainMm: number;
  tauBdMpa: number;
  stirrupCuttingLengthMm: number;
  sideFaceRequired: boolean;
  sideFaceBarsPerFace: number;
  sideFaceDiaMm: number;
  astMinMm2: number;
  astMaxMm2: number;
  bbsItems: BbsItem[];
  diaSummary: DiaSummary[];
  grandTotalWeightKg: number;
}
