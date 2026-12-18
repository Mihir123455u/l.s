import React from 'react';
import { Download } from 'lucide-react';
import type { BeamCalculation, BbsItem } from '../types/beam';
import { downloadTextFile, exportBbsToCsv } from '../lib/csvExporter';

interface BbsTableProps {
  calc: BeamCalculation;
}

const ShapeDiagram: React.FC<{ shapeType: BbsItem['shapeType'] }> = ({ shapeType }) => {
  switch (shapeType) {
    case 'u_bar':
      return (
        <svg viewBox="0 0 64 24" className="w-16 h-6 text-slate-700">
          <path d="M 8 18 L 8 6 L 56 6 L 56 18" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'l_bar_left':
      return (
        <svg viewBox="0 0 64 24" className="w-16 h-6 text-amber-700">
          <path d="M 10 18 L 10 6 L 52 6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'l_bar_right':
      return (
        <svg viewBox="0 0 64 24" className="w-16 h-6 text-amber-700">
          <path d="M 12 6 L 54 6 L 54 18" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'cranked':
      return (
        <svg viewBox="0 0 64 24" className="w-16 h-6 text-emerald-700">
          <path d="M 4 6 L 14 6 L 22 18 L 42 18 L 50 6 L 60 6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'stirrup':
      return (
        <svg viewBox="0 0 64 24" className="w-16 h-6 text-slate-600">
          <rect x="22" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M 22 7 L 27 11 M 25 4 L 29 8" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 24" className="w-16 h-6 text-emerald-700">
          <line x1="8" y1="12" x2="56" y2="12" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
  }
};

export const BbsTable: React.FC<BbsTableProps> = ({ calc }) => {
  const handleDownloadCsv = () => {
    const csv = exportBbsToCsv(calc);
    downloadTextFile(`${calc.spec.id}_BBS.csv`, csv, 'text/csv;charset=utf-8;');
  };

  return (
    <section id="bbs-section" className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Bar Bending Schedule (BBS) — {calc.spec.id}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cutting lengths include IS 2502 bend deductions and IS 456 development length ({calc.spec.concreteGrade} / {calc.spec.steelGrade}).
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="no-print inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export BBS CSV</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-2.5 px-4">Mark</th>
              <th className="py-2.5 px-4">Shape</th>
              <th className="py-2.5 px-4">Bar Description &amp; Formula</th>
              <th className="py-2.5 px-3 text-right">Dia (mm)</th>
              <th className="py-2.5 px-3 text-right">Nos.</th>
              <th className="py-2.5 px-3 text-right">Cut Len (mm)</th>
              <th className="py-2.5 px-3 text-right">Total Len (m)</th>
              <th className="py-2.5 px-4 text-right">Weight (kg)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {calc.bbsItems.map((item, idx) => (
              <tr key={`${item.mark}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                <td className="py-3 px-4 font-mono font-semibold text-slate-900 text-xs whitespace-nowrap">
                  {item.mark}
                </td>
                <td className="py-3 px-4">
                  <ShapeDiagram shapeType={item.shapeType} />
                </td>
                <td className="py-3 px-4">
                  <div className="font-medium text-slate-900 text-xs">{item.description}</div>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono">
                    {item.zoneLabel} · {item.formulaNote}
                  </div>
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                  {item.diaMm}Ø
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-900 font-medium">
                  {item.count}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-900 font-semibold">
                  {item.cuttingLengthMm.toLocaleString()}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                  {item.totalLengthM.toFixed(2)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-900 font-semibold">
                  {item.totalWeightKg.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Diameter Summary Strip */}
      <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <span className="font-semibold text-slate-700">Steel Summary by Dia:</span>
          {calc.diaSummary.map((d) => (
            <div key={d.diaMm} className="font-mono tabular-nums text-slate-700">
              <span className="font-semibold text-slate-900">{d.diaMm}mm:</span> {d.totalLengthM.toFixed(2)} m ·{' '}
              <span className="font-semibold text-slate-900">{d.totalWeightKg.toFixed(2)} kg</span>
            </div>
          ))}
        </div>

        <div className="text-sm font-mono tabular-nums font-bold text-slate-900">
          Grand Total: {calc.grandTotalWeightKg.toFixed(2)} kg
        </div>
      </div>
    </section>
  );
};
