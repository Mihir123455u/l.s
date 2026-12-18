import React from 'react';
import { calculateBeamLS } from '../lib/beamEngine';
import type { BeamSpec } from '../types/beam';

interface MultiBeamScheduleTableProps {
  beams: BeamSpec[];
  activeBeamIndex: number;
  onSelectBeam: (index: number) => void;
}

export const MultiBeamScheduleTable: React.FC<MultiBeamScheduleTableProps> = ({
  beams,
  activeBeamIndex,
  onSelectBeam,
}) => {
  const calculations = beams.map((b) => calculateBeamLS(b));
  const totalProjectSteelKg = calculations.reduce((acc, c) => acc + c.grandTotalWeightKg, 0);

  return (
    <section id="schedule-section" className="no-print bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Project Beam Grid Schedule ({beams.length} Lines)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any continuous beam line to inspect its full Longitudinal Section (L.S.), columns, and BBS.
          </p>
        </div>

        <div className="text-xs font-mono tabular-nums font-semibold text-slate-900">
          Combined Steel: {totalProjectSteelKg.toFixed(2)} kg
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-2.5 px-4">Grid / Beam</th>
              <th className="py-2.5 px-3">Size (mm)</th>
              <th className="py-2.5 px-3 text-right">Spans / Cols</th>
              <th className="py-2.5 px-3 text-right">Total Run (mm)</th>
              <th className="py-2.5 px-3 text-right">Span 1 L/4</th>
              <th className="py-2.5 px-3 text-right">Span 1 L/8</th>
              <th className="py-2.5 px-3">Main Bars</th>
              <th className="py-2.5 px-4 text-right">Steel (kg)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {calculations.map((calc, idx) => {
              const s = calc.spec;
              const sp1 = s.spans[0];
              const isSelected = idx === activeBeamIndex;
              return (
                <tr
                  key={`${s.id}-${idx}`}
                  onClick={() => onSelectBeam(idx)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {s.id}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {s.widthMm} × {s.depthMm}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-700 font-medium">
                    {s.spans.length}S · {s.columns.length}C
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                    {calc.totalBeamLengthMm.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-amber-700">
                    {calc.lBy4Mm}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-emerald-700">
                    {calc.lBy8Mm}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                    T:{sp1.topThroughCount}-{sp1.topThroughDia}Ø / B:{sp1.bottomThroughCount}-{sp1.bottomThroughDia}Ø
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {calc.grandTotalWeightKg.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
