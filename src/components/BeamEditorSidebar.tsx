import React, { useRef, useState } from 'react';
import { FileSpreadsheet, Loader2, Minus, Plus, RotateCcw, Upload } from 'lucide-react';
import type {
  BeamSpanSpec,
  BeamSpec,
  BottomDetailMode,
  ConcreteGrade,
  SteelGrade,
} from '../types/beam';
import { downloadTextFile, getSampleScheduleCsv } from '../lib/csvExporter';

interface BeamEditorSidebarProps {
  beams: BeamSpec[];
  activeBeamIndex: number;
  onSelectBeam: (index: number) => void;
  onUpdateBeam: (updated: BeamSpec) => void;
  onAddBeam: () => void;
  onResetSamples: () => void;
  onUploadFile: (file: File) => void;
  onRetryUpload?: () => void;
  isParsing: boolean;
  parseMessage: string | null;
  parseError: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export const BeamEditorSidebar: React.FC<BeamEditorSidebarProps> = ({
  beams,
  activeBeamIndex,
  onSelectBeam,
  onUpdateBeam,
  onAddBeam,
  onResetSamples,
  onUploadFile,
  onRetryUpload,
  isParsing,
  parseMessage,
  parseError,
  fileInputRef,
}) => {
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const [activeSpanIdx, setActiveSpanIdx] = useState(0);

  const spec = beams[activeBeamIndex];
  const safeSpanIdx = spec ? Math.min(activeSpanIdx, Math.max(0, spec.spans.length - 1)) : 0;
  const activeSpan = spec?.spans[safeSpanIdx];
  const leftCol = spec?.columns[safeSpanIdx];
  const rightCol = spec?.columns[safeSpanIdx + 1];

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
      e.target.value = '';
    }
  };

  const updateBeamField = <K extends keyof BeamSpec>(key: K, value: BeamSpec[K]) => {
    if (!spec) return;
    onUpdateBeam({ ...spec, [key]: value });
  };

  const updateSpanField = <K extends keyof BeamSpanSpec>(key: K, value: BeamSpanSpec[K]) => {
    if (!spec || !activeSpan) return;
    const nextSpans = spec.spans.map((sp, i) => (i === safeSpanIdx ? { ...sp, [key]: value } : sp));
    onUpdateBeam({ ...spec, spans: nextSpans });
  };

  const updateColumnField = (colIndex: number, field: 'name' | 'widthMm', val: string | number) => {
    if (!spec) return;
    const nextCols = spec.columns.map((c, i) => (i === colIndex ? { ...c, [field]: val } : c));
    onUpdateBeam({ ...spec, columns: nextCols });
  };

  const handleAddSpan = () => {
    if (!spec || !activeSpan) return;
    const nextColNum = spec.columns.length + 1;
    const nextCols = [...spec.columns, { name: `C${nextColNum}`, widthMm: leftCol?.widthMm ?? 300 }];
    const nextSpans = [...spec.spans, { ...activeSpan }];
    onUpdateBeam({ ...spec, columns: nextCols, spans: nextSpans });
    setActiveSpanIdx(nextSpans.length - 1);
  };

  const handleRemoveSpan = () => {
    if (!spec || spec.spans.length <= 1) return;
    const nextSpans = spec.spans.filter((_, i) => i !== safeSpanIdx);
    const nextCols = spec.columns.slice(0, nextSpans.length + 1);
    onUpdateBeam({ ...spec, columns: nextCols, spans: nextSpans });
    setActiveSpanIdx(Math.max(0, safeSpanIdx - 1));
  };

  const handleApplyBarsToAllSpans = () => {
    if (!spec || !activeSpan) return;
    const nextSpans = spec.spans.map((sp) => ({
      ...activeSpan,
      clearSpanMm: sp.clearSpanMm,
    }));
    onUpdateBeam({ ...spec, spans: nextSpans });
  };

  const spanNumInput = (label: string, key: keyof BeamSpanSpec, step = 1, min = 0) => {
    if (!activeSpan) return null;
    return (
      <label className="block">
        <span className="block text-xs text-slate-600 mb-1">{label}</span>
        <input
          type="number"
          min={min}
          step={step}
          value={Number(activeSpan[key])}
          onChange={(e) => updateSpanField(key, Number(e.target.value) as BeamSpanSpec[typeof key])}
          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
      </label>
    );
  };

  const beamNumInput = (label: string, key: keyof BeamSpec, step = 1, min = 0) => {
    if (!spec) return null;
    return (
      <label className="block">
        <span className="block text-xs text-slate-600 mb-1">{label}</span>
        <input
          type="number"
          min={min}
          step={step}
          value={Number(spec[key])}
          onChange={(e) => updateBeamField(key, Number(e.target.value) as BeamSpec[typeof key])}
          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
      </label>
    );
  };

  return (
    <aside className="no-print w-full lg:w-[348px] shrink-0 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 h-fit">
      {/* File Upload Dropzone */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Upload Beam / Grid File</h2>
          <button
            type="button"
            onClick={() => downloadTextFile('Sample_Beam_Schedule.csv', getSampleScheduleCsv(), 'text/csv;charset=utf-8;')}
            className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Sample CSV</span>
          </button>
        </div>

        <div
          ref={dropZoneRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className="border border-dashed border-slate-300 hover:border-blue-600 hover:bg-blue-50/40 rounded-lg p-4 text-center cursor-pointer transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.pdf,.xlsx,.xls,.csv,.dxf,.txt,.json"
            onChange={handleFileChange}
            className="hidden"
          />
          {isParsing ? (
            <div className="flex flex-col items-center gap-2 py-2">
              <Loader2 className="w-5 h-5 text-blue-700 animate-spin" />
              <div className="text-xs font-medium text-slate-800">Detecting columns, continuous spans &amp; L.S. ...</div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <Upload className="w-5 h-5 text-slate-500" />
              <div className="text-xs font-medium text-slate-800">
                Drop plan image, PDF, Excel, or DXF
              </div>
              <div className="text-[11px] text-slate-500">
                Auto-detects continuous beam grids &amp; blue columns
              </div>
            </div>
          )}
        </div>

        {parseMessage && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
            {parseMessage}
          </div>
        )}
        {parseError && (
          <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-md px-3 py-2 space-y-2">
            <div>{parseError}</div>
            {onRetryUpload && (
              <button
                type="button"
                onClick={onRetryUpload}
                className="px-2.5 py-1 text-xs font-medium text-red-800 bg-red-100 hover:bg-red-200 rounded transition-colors"
              >
                Retry Upload
              </button>
            )}
          </div>
        )}
      </div>

      {/* Beam Grid Selector Tabs */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Beam Grid Lines ({beams.length})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAddBeam}
              className="text-xs text-blue-700 hover:text-blue-800 font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={onResetSamples}
              className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
              title="Reset to sample beams"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {beams.map((b, idx) => (
            <button
              key={`${b.id}-${idx}`}
              type="button"
              onClick={() => {
                onSelectBeam(idx);
                setActiveSpanIdx(0);
              }}
              className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                idx === activeBeamIndex
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {b.id}
            </button>
          ))}
        </div>
      </div>

      {/* Active Beam Grid & Span Parameter Editor */}
      {spec && activeSpan && (
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">Beam / Grid ID</span>
              <input
                type="text"
                value={spec.id}
                onChange={(e) => updateBeamField('id', e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </label>
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">Floor / Level</span>
              <input
                type="text"
                value={spec.floorLabel}
                onChange={(e) => updateBeamField('floorLabel', e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </label>
          </div>

          {/* Section Dimensions */}
          <div className="grid grid-cols-3 gap-2">
            {beamNumInput('Width b', 'widthMm', 10, 150)}
            {beamNumInput('Depth D', 'depthMm', 25, 200)}
            {beamNumInput('Cover', 'clearCoverMm', 5, 15)}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">Concrete</span>
              <select
                value={spec.concreteGrade}
                onChange={(e) => updateBeamField('concreteGrade', e.target.value as ConcreteGrade)}
                className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              >
                <option value="M20">M20</option>
                <option value="M25">M25</option>
                <option value="M30">M30</option>
                <option value="M35">M35</option>
                <option value="M40">M40</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">Steel</span>
              <select
                value={spec.steelGrade}
                onChange={(e) => updateBeamField('steelGrade', e.target.value as SteelGrade)}
                className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              >
                <option value="Fe415">Fe415</option>
                <option value="Fe500">Fe500</option>
                <option value="Fe550">Fe550</option>
              </select>
            </label>
          </div>

          {/* Continuous Spans Manager */}
          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Continuous Spans ({spec.spans.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddSpan}
                  className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" />
                  <span>Span</span>
                </button>
                {spec.spans.length > 1 && (
                  <button
                    type="button"
                    onClick={handleRemoveSpan}
                    className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded inline-flex items-center gap-0.5"
                    title="Remove selected span"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {spec.spans.map((sp, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActiveSpanIdx(i)}
                  className={`px-2 py-1 text-[11px] font-mono rounded transition-colors ${
                    i === safeSpanIdx
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {sp.spanName || `S${i + 1}`} ({sp.clearSpanMm})
                </button>
              ))}
            </div>

            {/* Span & Adjacent Blue Columns */}
            <div className="grid grid-cols-3 gap-2">
              {spanNumInput(`Span ${safeSpanIdx + 1} (mm)`, 'clearSpanMm', 50, 600)}
              {leftCol && (
                <label className="block">
                  <span className="block text-xs text-blue-700 mb-1">{leftCol.name} Width</span>
                  <input
                    type="number"
                    min={150}
                    step={25}
                    value={leftCol.widthMm}
                    onChange={(e) => updateColumnField(safeSpanIdx, 'widthMm', Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                  />
                </label>
              )}
              {rightCol && (
                <label className="block">
                  <span className="block text-xs text-blue-700 mb-1">{rightCol.name} Width</span>
                  <input
                    type="number"
                    min={150}
                    step={25}
                    value={rightCol.widthMm}
                    onChange={(e) => updateColumnField(safeSpanIdx + 1, 'widthMm', Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Curtailment Rules */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">Top Extra Rule</span>
              <select
                value={spec.topCurtailRatio}
                onChange={(e) => updateBeamField('topCurtailRatio', Number(e.target.value))}
                className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              >
                <option value={0.25}>L/4 (0.25L)</option>
                <option value={0.3333}>L/3 (0.33L)</option>
                <option value={0.3}>0.30L</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-xs text-slate-600 mb-1">Bot Cutoff Rule</span>
              <select
                value={spec.bottomCurtailRatio}
                onChange={(e) => updateBeamField('bottomCurtailRatio', Number(e.target.value))}
                className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              >
                <option value={0.125}>L/8 (0.125L)</option>
                <option value={0.1429}>L/7 (0.143L)</option>
                <option value={0.1}>L/10 (0.10L)</option>
              </select>
            </label>
          </div>

          {/* Top & Bottom Reinforcement for Active Span */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Span {safeSpanIdx + 1} Reinforcement
              </span>
              {spec.spans.length > 1 && (
                <button
                  type="button"
                  onClick={handleApplyBarsToAllSpans}
                  className="text-[11px] text-blue-700 hover:underline font-medium"
                >
                  Apply to All Spans
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {spanNumInput('Top Thru Nos.', 'topThroughCount', 1, 2)}
              {spanNumInput('Top Thru Dia', 'topThroughDia', 2, 8)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {spanNumInput('Top Extra L Nos.', 'topExtraLeftCount', 1, 0)}
              {spanNumInput('Top Extra L Dia', 'topExtraLeftDia', 2, 8)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {spanNumInput('Top Extra R Nos.', 'topExtraRightCount', 1, 0)}
              {spanNumInput('Top Extra R Dia', 'topExtraRightDia', 2, 8)}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium text-slate-700">Bottom Mode</span>
              <select
                value={spec.bottomDetailMode}
                onChange={(e) => updateBeamField('bottomDetailMode', e.target.value as BottomDetailMode)}
                className="px-2 py-1 text-xs bg-slate-100 border border-slate-200 rounded"
              >
                <option value="curtailed">Curtailed @ L/8</option>
                <option value="cranked">Cranked @ L/8</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {spanNumInput('Bot Thru Nos.', 'bottomThroughCount', 1, 2)}
              {spanNumInput('Bot Thru Dia', 'bottomThroughDia', 2, 8)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {spanNumInput('Bot Extra Nos.', 'bottomExtraCount', 1, 0)}
              {spanNumInput('Bot Extra Dia', 'bottomExtraDia', 2, 8)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {spanNumInput('Stirrup Dia', 'stirrupDia', 2, 6)}
              {spanNumInput('Stirrup Legs', 'stirrupLegs', 2, 2)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {spanNumInput('End L/4 c/c', 'stirrupEndSpacingMm', 10, 50)}
              {spanNumInput('Mid L/2 c/c', 'stirrupMidSpacingMm', 10, 75)}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
