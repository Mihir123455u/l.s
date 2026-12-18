import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { BeamCalculation } from '../types/beam';

interface CalculationsPanelProps {
  calc: BeamCalculation;
}

export const CalculationsPanel: React.FC<CalculationsPanelProps> = ({ calc }) => {
  const { spec, spanCalcs } = calc;
  const firstSc = spanCalcs[0];

  const allBotOk = spanCalcs.every((sc) => sc.astBottomMm2 >= calc.astMinMm2 && sc.astBottomMm2 <= calc.astMaxMm2);
  const allDeflectionOk = spanCalcs.every((sc) => sc.spanToEffectiveDepth <= sc.spanToDepthLimit);

  return (
    <section id="calculations-section" className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            L/4 &amp; L/8 Detailing Calculations — {spec.id}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Span-by-span curtailment lengths, continuous interior support L/4 hogging projections, and IS 456:2000 checks.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            {allBotOk ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            )}
            <span>{allBotOk ? 'Ast within IS 456 limits' : 'Check Ast min/max limits'}</span>
          </span>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            {allDeflectionOk ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            )}
            <span className="font-mono tabular-nums">
              Max L/d = {Math.max(...spanCalcs.map((s) => s.spanToEffectiveDepth))} (Limit {firstSc.spanToDepthLimit})
            </span>
          </span>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-b border-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Grid Run</div>
          <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1">
            {calc.totalBeamLengthMm.toLocaleString()} mm
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
            {spanCalcs.length} Spans · {spec.columns.length} Columns
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-amber-700 font-medium">Span 1 Top Extra (L/4)</div>
          <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1">
            {firstSc.topCurtailLeftMm.toLocaleString()} mm
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
            {(spec.topCurtailRatio * 100).toFixed(1)}% of L from col face
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-emerald-700 font-medium">Span 1 Bot Cutoff (L/8)</div>
          <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1">
            {firstSc.bottomCurtailMm.toLocaleString()} mm
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
            Active bar = {firstSc.bottomCurtailedBarSpanMm.toLocaleString()} mm
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Development Length (Ld)</div>
          <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1">
            {calc.ldMainMm} mm
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
            τbd = {calc.tauBdMpa} MPa ({spec.concreteGrade})
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Effective Depth (d)</div>
          <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1">
            {calc.effectiveDepthMm} mm
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
            Ast min = {calc.astMinMm2} mm²
          </div>
        </div>
      </div>

      {/* Span-by-Span L/4 and L/8 Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-2.5 px-4">Span</th>
              <th className="py-2.5 px-3">Supports</th>
              <th className="py-2.5 px-3 text-right">Clear Span L</th>
              <th className="py-2.5 px-3 text-right text-amber-700">L/4 (Top &amp; Stirrup)</th>
              <th className="py-2.5 px-3 text-right text-emerald-700">L/8 (Bot Cutoff)</th>
              <th className="py-2.5 px-3 text-right">Bot Bar (L - 2×L/8)</th>
              <th className="py-2.5 px-3 text-right">Mid Zone (L/2)</th>
              <th className="py-2.5 px-4 text-right">Stirrups (End + Mid)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {spanCalcs.map((sc) => (
              <tr key={sc.spanIndex} className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                  {sc.span.spanName || `Span ${sc.spanIndex + 1}`}
                </td>
                <td className="py-2.5 px-3 font-mono text-blue-700">
                  {sc.leftCol.name} ({sc.leftCol.widthMm}) – {sc.rightCol.name} ({sc.rightCol.widthMm})
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {sc.span.clearSpanMm} mm
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                  {sc.topCurtailLeftMm} mm
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                  {sc.bottomCurtailMm} mm
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                  {sc.bottomCurtailedBarSpanMm} mm
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                  {sc.lBy2Mm} mm
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                  {sc.endStirrupCountEachSide * 2} + {sc.midStirrupCount} = {sc.totalStirrupCount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
