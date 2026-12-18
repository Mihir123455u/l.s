import type { BeamCalculation } from '../types/beam';

export function exportBbsToCsv(calc: BeamCalculation): string {
  const { spec } = calc;
  const headers = [
    'Beam ID',
    'Bar Mark',
    'Description',
    'Zone / Rule',
    'Dia (mm)',
    'No. of Bars',
    'Cutting Length (mm)',
    'Total Length (m)',
    'Unit Weight (kg/m)',
    'Total Weight (kg)',
    'Formula',
  ];

  const rows = calc.bbsItems.map((item) => [
    spec.id,
    item.mark,
    item.description,
    item.zoneLabel,
    item.diaMm,
    item.count,
    item.cuttingLengthMm,
    item.totalLengthM,
    item.unitWeightKgPerM,
    item.totalWeightKg,
    item.formulaNote,
  ]);

  const summaryRows = [
    [],
    ['Summary by Bar Diameter'],
    ['Dia (mm)', 'Total Length (m)', 'Total Weight (kg)'],
    ...calc.diaSummary.map((d) => [d.diaMm, d.totalLengthM, d.totalWeightKg]),
    ['Grand Total Weight (kg)', '', calc.grandTotalWeightKg],
  ];

  const escape = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  return [...[headers], ...rows, ...summaryRows].map((r) => r.map(escape).join(',')).join('\n');
}

export function getSampleScheduleCsv(): string {
  return [
    'Beam ID,Floor,Clear Span (mm),Width (mm),Depth (mm),Left Support Width (mm),Right Support Width (mm),Concrete,Steel,Top Through,Top Extra Left,Top Extra Right,Bottom Through,Bottom Extra,Bottom Mode,Stirrup End,Stirrup Mid',
    'PB-01,Plinth Level,4800,230,450,300,300,M25,Fe500,2-16,2-16,2-16,3-16,2-12,curtailed,2L-8@100,2L-8@175',
    'FB-04,First Floor,6000,300,600,400,400,M25,Fe500,3-16,2-20,2-20,3-20,2-16,curtailed,2L-8@100,2L-8@150',
    'SB-02,Second Floor,5200,250,500,350,350,M30,Fe500,2-12,2-16,2-16,3-16,2-16,cranked,2L-8@110,2L-8@180',
  ].join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
