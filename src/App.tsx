import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileCode2, Printer, Upload } from 'lucide-react';
import { calculateBeamLS, SAMPLE_BEAMS } from './lib/beamEngine';
import { downloadTextFile } from './lib/csvExporter';
import { generateAllBeamsDxf, generateBeamDxf } from './lib/dxfExporter';
import { parseUploadedBeamFile } from './lib/fileParser';
import type { BeamSpec } from './types/beam';
import { BeamEditorSidebar } from './components/BeamEditorSidebar';
import { BeamLSectionCanvas } from './components/BeamLSectionCanvas';
import { CalculationsPanel } from './components/CalculationsPanel';
import { BbsTable } from './components/BbsTable';
import { MultiBeamScheduleTable } from './components/MultiBeamScheduleTable';

const STORAGE_KEY = 'beamls_project_beams_v3';

export default function App() {
  const [beams, setBeams] = useState<BeamSpec[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as BeamSpec[];
        if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0]?.spans)) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return SAMPLE_BEAMS;
  });

  const [activeBeamIndex, setActiveBeamIndex] = useState(0);
  const [isParsing, setIsParsing] = useState(false);
  const [parseMessage, setParseMessage] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const [canvasTheme, setCanvasTheme] = useState<'dark' | 'paper'>('paper');
  const [viewMode, setViewMode] = useState<'all' | 'single'>('all');
  const [showStirrups, setShowStirrups] = useState(true);
  const [showZoneDimensions, setShowZoneDimensions] = useState(true);
  const [showCrossSections, setShowCrossSections] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastUploadedFileRef = useRef<File | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(beams));
    } catch {
      // ignore storage quota errors
    }
  }, [beams]);

  const safeIndex = Math.min(activeBeamIndex, Math.max(0, beams.length - 1));
  const allCalculations = useMemo(() => beams.map((b) => calculateBeamLS(b)), [beams]);
  const calc = allCalculations[safeIndex] ?? calculateBeamLS(SAMPLE_BEAMS[0]);
  const activeBeam = calc.spec;

  const handleUpdateBeam = (updated: BeamSpec) => {
    setBeams((prev) => prev.map((b, idx) => (idx === safeIndex ? updated : b)));
  };

  const handleAddBeam = () => {
    const newIndex = beams.length + 1;
    const newBeam: BeamSpec = {
      ...activeBeam,
      id: `B-${String(newIndex).padStart(2, '0')}`,
    };
    setBeams((prev) => [...prev, newBeam]);
    setActiveBeamIndex(beams.length);
  };

  const handleResetSamples = () => {
    setBeams(SAMPLE_BEAMS);
    setActiveBeamIndex(0);
    setParseMessage(null);
    setParseError(null);
  };

  const handleUploadFile = async (file: File) => {
    lastUploadedFileRef.current = file;
    setIsParsing(true);
    setParseError(null);
    setParseMessage(null);

    try {
      const result = await parseUploadedBeamFile(file);
      setBeams(result.beams);
      setActiveBeamIndex(0);
      setParseMessage(result.notes);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to parse uploaded file.';
      setParseError(msg);
    } finally {
      setIsParsing(false);
    }
  };

  const handleRetryUpload = () => {
    if (lastUploadedFileRef.current && !isParsing) {
      void handleUploadFile(lastUploadedFileRef.current);
    }
  };

  const handleDownloadDxf = () => {
    const dxf = generateBeamDxf(calc);
    downloadTextFile(`${calc.spec.id}_L_Section.dxf`, dxf, 'application/dxf');
  };

  const handleDownloadAllDxf = () => {
    const dxf = generateAllBeamsDxf(allCalculations);
    downloadTextFile(`All_Beams_L_Section.dxf`, dxf, 'application/dxf');
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgRef.current);
    downloadTextFile(`${calc.spec.id}_L_Section.svg`, svgString, 'image/svg+xml;charset=utf-8');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
        <a
          href="#ls-drawing"
          className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          BeamLS Studio
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#ls-drawing" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            L-Section
          </a>
          <a href="#calculations-section" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            L/4 &amp; L/8 Math
          </a>
          <a href="#bbs-section" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            BBS Table
          </a>
          <a href="#schedule-section" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Beam Schedule
          </a>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload File</span>
          </button>
        </div>
      </header>

      {/* Main Engineering Workspace */}
      <main className="flex-1 w-full max-w-[1520px] mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-6">
        <BeamEditorSidebar
          beams={beams}
          activeBeamIndex={safeIndex}
          onSelectBeam={setActiveBeamIndex}
          onUpdateBeam={handleUpdateBeam}
          onAddBeam={handleAddBeam}
          onResetSamples={handleResetSamples}
          onUploadFile={handleUploadFile}
          onRetryUpload={lastUploadedFileRef.current ? handleRetryUpload : undefined}
          isParsing={isParsing}
          parseMessage={parseMessage}
          parseError={parseError}
          fileInputRef={fileInputRef}
        />

        <div className="flex-1 min-w-0 space-y-6 print-only-full">
          {/* Workspace Controls & Export Strip */}
          <div className="no-print bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <h1 className="text-sm font-semibold text-slate-900">
                Beam {calc.spec.id}
              </h1>
              <span aria-hidden="true">·</span>
              <span>{calc.spec.floorLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {calc.spec.concreteGrade} / {calc.spec.steelGrade}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {calc.grandTotalWeightKg.toFixed(2)} kg Steel
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-3 text-xs text-slate-700 mr-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showZoneDimensions}
                    onChange={(e) => setShowZoneDimensions(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>L/4 &amp; L/8 Dims</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showStirrups}
                    onChange={(e) => setShowStirrups(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Stirrups</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showCrossSections}
                    onChange={(e) => setShowCrossSections(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Sections</span>
                </label>
              </div>

              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('all')}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    viewMode === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All L.S. ({beams.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('single')}
                  className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                    viewMode === 'single'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Single
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadAllDxf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>All L.S. (.DXF)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDxf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>This DXF</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Sheet</span>
                </button>
              </div>
            </div>
          </div>

          {/* Primary Focal Anchor: Interactive L-Section CAD Canvas (All Beams or Active Single) */}
          <div id="ls-drawing" className="space-y-5">
            {viewMode === 'all' ? (
              allCalculations.map((itemCalc, idx) => (
                <div
                  key={`${itemCalc.spec.id}-${idx}`}
                  onClick={() => setActiveBeamIndex(idx)}
                  className={`rounded-lg transition-shadow ${
                    idx === safeIndex ? 'ring-2 ring-blue-600/70' : ''
                  }`}
                >
                  <BeamLSectionCanvas
                    calc={itemCalc}
                    showStirrups={showStirrups}
                    showZoneDimensions={showZoneDimensions}
                    showCrossSections={showCrossSections}
                    canvasTheme={canvasTheme}
                    onToggleTheme={() => setCanvasTheme((t) => (t === 'dark' ? 'paper' : 'dark'))}
                    svgRef={idx === safeIndex ? svgRef : { current: null }}
                  />
                </div>
              ))
            ) : (
              <BeamLSectionCanvas
                calc={calc}
                showStirrups={showStirrups}
                showZoneDimensions={showZoneDimensions}
                showCrossSections={showCrossSections}
                canvasTheme={canvasTheme}
                onToggleTheme={() => setCanvasTheme((t) => (t === 'dark' ? 'paper' : 'dark'))}
                svgRef={svgRef}
              />
            )}
          </div>

          {/* Step-by-Step L/4 & L/8 Math */}
          <CalculationsPanel calc={calc} />

          {/* Bar Bending Schedule */}
          <BbsTable calc={calc} />

          {/* Multi-Beam Project Table */}
          <MultiBeamScheduleTable
            beams={beams}
            activeBeamIndex={safeIndex}
            onSelectBeam={setActiveBeamIndex}
          />
        </div>
      </main>
    </div>
  );
}
