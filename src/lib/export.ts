import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  PageBreak,
  PageNumber,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import { BulletItem, Report, TestResult, TestType } from '../types';
import { evaluateCircuit, formatMm2, generateConclusions, summarizeLoads, TEST_CRITERIA, toNumber } from './electrical';
import { Issuer, fitInside, loadImage } from './company';
import { makePdfUnicodeSafe } from './pdfText';

export interface ExportOptions {
  includeIndex: boolean;
  includeCoverLogo: boolean;
  filename: string;
}

type LoadedImage = NonNullable<Awaited<ReturnType<typeof loadImage>>>;

// ---------------------------------------------------------------------------
// Modelo común: qué secciones lleva cada tipo de informe
// ---------------------------------------------------------------------------

type SectionKey =
  | 'generalidades' | 'instrumentos' | 'inspeccion' | 'trabajos' | 'memoria'
  | 'ensayos' | 'fotos' | 'conclusiones' | 'declaracion' | 'firmas';

const SECTION_TITLES: Record<Report['type'], Partial<Record<SectionKey, string>>> = {
  verificacion: {
    generalidades: 'GENERALIDADES', instrumentos: 'INSTRUMENTOS UTILIZADOS', inspeccion: 'INSPECCIÓN INICIAL',
    trabajos: 'TRABAJOS EJECUTADOS', memoria: 'MEMORIA DE CÁLCULO Y ESQUEMA UNILINEAL', ensayos: 'PRUEBAS Y ENSAYOS',
    fotos: 'REGISTRO FOTOGRÁFICO', conclusiones: 'CONCLUSIONES Y RECOMENDACIONES', declaracion: 'DECLARACIÓN DE RESPONSABILIDAD', firmas: 'FIRMAS',
  },
  inicial: {
    generalidades: 'GENERALIDADES', instrumentos: 'INSTRUMENTOS UTILIZADOS', inspeccion: 'OBSERVACIONES ENCONTRADAS',
    trabajos: 'TRABAJOS PENDIENTES A REALIZAR', memoria: 'ESQUEMA UNILINEAL Y CUADRO DE CARGAS',
    fotos: 'REGISTRO FOTOGRÁFICO', conclusiones: 'CONCLUSIONES Y RECOMENDACIONES', declaracion: 'DECLARACIÓN DE RESPONSABILIDAD', firmas: 'FIRMAS',
  },
  imagenes: { generalidades: 'ANTECEDENTES GENERALES', fotos: 'REGISTRO FOTOGRÁFICO', firmas: 'FIRMAS' },
};

function sectionPlan(type: Report['type']): { key: SectionKey; title: string }[] {
  return Object.entries(SECTION_TITLES[type]).map(([key, title], i) => ({ key: key as SectionKey, title: `${i + 1}. ${title}` }));
}

const TEST_LABELS: Record<TestType, string> = {
  continuidad: 'Continuidad de conductores de protección',
  aislacion: 'Resistencia de aislación',
  tierra: 'Resistencia de puesta a tierra',
  bucle: 'Impedancia del bucle de falla',
  diferencial: 'Protecciones diferenciales',
};

const TEST_METHOD_TEXT: Record<TestType, string> = {
  continuidad: 'Ensayo realizado con fuente de 4 V a 24 V en vacío, en corriente continua o alterna, con intensidad mínima de 0,2 A, aplicado sobre los conductores de protección (incluidas las conexiones equipotenciales) y los conductores activos de circuitos finales en bucle.',
  aislacion: 'La resistencia de aislación se mide entre conductores de fase, entre fase y neutro, entre fase y conductor de protección, y entre neutro y conductor de protección.',
  tierra: 'Medición por el método de caída de potencial con configuración de tres electrodos.',
  bucle: 'Verificación de la eficacia de la protección contra contactos indirectos por desconexión automática de la alimentación.',
  diferencial: 'Verificación del tiempo de disparo de los protectores diferenciales a su corriente nominal de operación (IΔn).',
};

const resultLabel = (t: TestResult) => (t.status === 'cumple' ? 'Conforme' : t.status === 'no_cumple' ? 'No conforme' : 'Pendiente');
const criterionLabel = (t: TestResult) => TEST_CRITERIA[t.type]?.label ?? '—';

function reportTypeLabel(type: Report['type']): string {
  return type === 'verificacion' ? 'INFORME TÉCNICO DE VERIFICACIÓN' : type === 'inicial' ? 'INFORME TÉCNICO INICIAL' : 'INFORME DE REGISTRO FOTOGRÁFICO';
}

function reportTitle(report: Report): string {
  return report.projectName.trim() || 'Informe eléctrico';
}

export function formatDateCL(iso?: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}-${m}-${y}` : iso;
}

function ubicacion(report: Report): string {
  return [report.address, report.commune, report.region].filter(Boolean).join(', ');
}

function coordenadas(report: Report): string {
  return report.utmY && report.utmX ? `${report.utmY} ; ${report.utmX} (lat ; lon, WGS84)` : '';
}

function cleanFilename(filename: string): string {
  const cleaned = filename.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_');
  return cleaned || 'informe_electrico';
}

interface PreparedData {
  report: Report;
  issuer: Issuer;
  options: ExportOptions;
  plan: { key: SectionKey; title: string }[];
  conclusions: string;
  recommendations: string[];
  logo: LoadedImage | null;
  signature: LoadedImage | null;
  clientSignature: LoadedImage | null;
  cover: LoadedImage | null;
  plant: LoadedImage | null;
  schema: LoadedImage | null;
  calc: LoadedImage | null;
  photos: { caption: string; image: LoadedImage | null }[];
}

async function prepare(report: Report, issuer: Issuer, options: ExportOptions): Promise<PreparedData> {
  const auto = generateConclusions({
    observations: report.observations, tests: report.type === 'verificacion' ? report.tests : [],
    worksRealized: report.worksRealized, worksPending: report.worksPending, worksTodo: report.worksTodo,
    loadCircuits: report.details?.loadCircuits, installationType: report.installationType,
  });
  const recommendationsText = report.details?.recommendations?.trim() || auto.recommendations;
  const photos = report.photos.slice().sort((a, b) => a.order - b.order);
  const [logo, signature, clientSignature, cover, plant, schema, calc, ...photoImages] = await Promise.all([
    options.includeCoverLogo ? loadImage(issuer.logoUrl) : Promise.resolve(null),
    loadImage(issuer.signatureUrl),
    loadImage(report.details?.clientSignature?.imageUrl || ''),
    loadImage(report.coverPhotoUrl || photos[0]?.url || ''),
    loadImage(report.plantPhotoUrl || ''),
    loadImage(report.schemaUrl || ''),
    loadImage(report.calcUrl || ''),
    ...photos.map(p => loadImage(p.url)),
  ]);
  return {
    report, issuer, options,
    plan: sectionPlan(report.type),
    conclusions: report.details?.conclusions?.trim() || auto.conclusions,
    recommendations: recommendationsText.split('\n').map(s => s.trim()).filter(Boolean),
    logo, signature, clientSignature, cover, plant, schema, calc,
    photos: photos.map((p, i) => ({ caption: p.caption, image: photoImages[i] })),
  };
}

const sectionTitle = (d: PreparedData, key: SectionKey) => d.plan.find(s => s.key === key)?.title ?? '';
const sectionNumber = (d: PreparedData, key: SectionKey) => sectionTitle(d, key).split('.')[0];

function testsOf(report: Report, type: TestType): TestResult[] {
  return report.tests.filter(t => t.type === type && (t.value || t.status !== 'pendiente'));
}

function worksRows(report: Report): string[][] {
  const rows: [BulletItem, string][] = [
    ...report.worksRealized.map(w => [w, 'Ejecutado'] as [BulletItem, string]),
    ...report.worksTodo.map(w => [w, 'Por realizar'] as [BulletItem, string]),
    ...report.worksPending.map(w => [w, 'Pendiente'] as [BulletItem, string]),
  ];
  return rows.map(([w, estado], i) => [String(i + 1), w.text, w.group || '—', estado]);
}

function observationRows(items: BulletItem[]): string[][] {
  return items.map((o, i) => [String(i + 1), o.text, o.norm || '—', o.severity || '—']);
}

function loadRows(report: Report): string[][] {
  const circuits = report.details?.loadCircuits ?? [];
  return circuits.map(c => {
    const r = evaluateCircuit(c);
    return [
      c.name,
      c.phase === 'tri' ? '3F' : '1F',
      toNumber(c.powerW) ? Math.round(toNumber(c.powerW)).toLocaleString('es-CL') : '',
      r.currentA !== null ? r.currentA.toFixed(1).replace('.', ',') : '',
      r.conductorMm2 ? formatMm2(r.conductorMm2) : '',
      r.protectionA ? `${r.protectionA} A` : '',
      r.voltageDropPct !== null ? r.voltageDropPct.toFixed(2).replace('.', ',') : '',
    ];
  });
}

function generalRows(d: PreparedData): [string, string][] {
  const { report } = d;
  const det = report.details ?? {};
  const loads = det.loadCircuits?.length ? summarizeLoads(det.loadCircuits) : null;
  const rows: [string, string][] = [
    ['Propietario / mandante', report.client],
    ['RUT', report.clientRut],
    ['Dirección de la instalación', ubicacion(report)],
    ['Coordenadas geográficas', coordenadas(report)],
    ['Tipo de instalación', report.installationType],
    ['Nivel de tensión', report.voltageLevel || 'Baja tensión'],
    ['Fecha de inspección', formatDateCL(report.date)],
  ];
  if (report.type !== 'imagenes') {
    rows.push(
      ['N° de empalme / cliente distribuidora', det.meterNumber || ''],
      ['Empresa distribuidora', det.distributorCompany || ''],
      ['Tipo de empalme', det.supplyType || ''],
      ['Potencia instalada', det.installedPowerKw ? `${det.installedPowerKw} kW` : loads && loads.totalW ? `${loads.totalKw.toFixed(2).replace('.', ',')} kW (según cuadro de cargas)` : ''],
    );
  }
  return rows;
}

// ---------------------------------------------------------------------------
// DOCX
// ---------------------------------------------------------------------------

const AZUL = '1F4E79';
const GRIS = '808080';
const PLACEHOLDER = '7F7F7F';
const CONTENT_W = 9070;
const border = { style: BorderStyle.SINGLE, size: 4, color: 'A6A6A6' };
const allBorders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
type Align = (typeof AlignmentType)[keyof typeof AlignmentType];

const muted = (text: string) => new TextRun({ text, italics: true, color: PLACEHOLDER });

function h1(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 180 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: AZUL, space: 4 } },
    children: [new TextRun({ text, bold: true, color: AZUL, size: 28 })],
  });
}

function h2(text: string): Paragraph {
  return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 }, children: [new TextRun({ text, bold: true, color: AZUL, size: 24 })] });
}

function para(text: string, fallback = ''): Paragraph {
  return new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 120 }, children: [text ? new TextRun({ text }) : muted(fallback)] });
}

function bullet(text: string): Paragraph {
  return new Paragraph({ numbering: { reference: 'vinetas', level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text })] });
}

function cellPara(children: TextRun[], align?: Align): Paragraph {
  return new Paragraph({ alignment: align, spacing: { before: 50, after: 50 }, children });
}

function cell(text: string, width: number, opts: { shade?: string; bold?: boolean; align?: Align; color?: string; italics?: boolean; span?: number } = {}): TableCell {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    columnSpan: opts.span,
    verticalAlign: VerticalAlign.CENTER,
    margins: { left: 80, right: 80 },
    shading: opts.shade ? { type: ShadingType.CLEAR, fill: opts.shade, color: 'auto' } : undefined,
    children: [cellPara([new TextRun({ text, bold: opts.bold, italics: opts.italics, color: opts.color, size: 19 })], opts.align)],
  });
}

function dataTable(cols: { label: string; w: number }[], rows: string[][], emptyMessage: string, colorize?: (row: string[], col: number) => string | undefined): Table {
  const total = cols.reduce((s, c) => s + c.w, 0);
  const head = new TableRow({ tableHeader: true, children: cols.map(c => cell(c.label, c.w, { shade: 'DCE6F1', bold: true, color: '1F3864' })) });
  const body = rows.length
    ? rows.map(row => new TableRow({ cantSplit: true, children: cols.map((c, i) => cell(row[i] ?? '', c.w, { color: colorize?.(row, i) })) }))
    : [new TableRow({ children: [cell(emptyMessage, total, { span: cols.length, italics: true, color: PLACEHOLDER })] })];
  return new Table({ width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: cols.map(c => c.w), borders: allBorders, rows: [head, ...body] });
}

function keyValueTable(rows: [string, string][]): Table {
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [3400, CONTENT_W - 3400],
    borders: allBorders,
    rows: rows.map(([k, v]) => new TableRow({ children: [cell(k, 3400, { bold: true, shade: 'F2F2F2' }), cell(v || 'Sin especificar', CONTENT_W - 3400, { italics: !v, color: v ? undefined : PLACEHOLDER })] })),
  });
}

const severityColor = (row: string[], col: number) => (col === 3 ? (row[3] === 'Alta' ? 'C00000' : row[3] === 'Media' ? 'B26B00' : undefined) : undefined);
const resultColor = (row: string[], col: number) => (col === row.length - 1 ? (row[col] === 'Conforme' ? '2E7D32' : row[col] === 'No conforme' ? 'C00000' : undefined) : undefined);

/** Imagen con su proporción real, dentro de un máximo en píxeles. */
function imageParagraph(image: LoadedImage | null, maxW: number, maxH: number, fallback: string): Paragraph {
  if (!image) return new Paragraph({ alignment: AlignmentType.CENTER, children: [muted(fallback)] });
  const size = fitInside(image.width, image.height, maxW, maxH);
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 120 }, children: [new ImageRun({ data: image.data, transformation: size, type: image.type })] });
}

const spacer = () => new Paragraph({ children: [] });
const pageBreak = () => new Paragraph({ children: [new PageBreak()] });

function docxCover(d: PreparedData): (Paragraph | Table)[] {
  const { report, issuer } = d;
  const out: (Paragraph | Table)[] = [];
  if (d.logo) out.push(imageParagraph(d.logo, 200, 70, ''));
  out.push(
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: d.logo ? 200 : 900, after: 60 }, children: [new TextRun({ text: reportTypeLabel(report.type), bold: true, color: AZUL, size: 40 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, children: [new TextRun({ text: 'INSTALACIÓN ELÉCTRICA', bold: true, color: AZUL, size: 28 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new TextRun({ text: reportTitle(report).toUpperCase(), bold: true, size: 28 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [ubicacion(report) ? new TextRun({ text: ubicacion(report), size: 22 }) : muted('[Dirección – Comuna – Región]')] }),
  );
  if (coordenadas(report)) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: `Coordenadas: ${coordenadas(report)}`, size: 20, color: '595959' })] }));
  if (report.installationType) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text: report.installationType, italics: true, size: 22 })] }));
  out.push(imageParagraph(d.cover, 480, 280, '[Fotografía de fachada principal]'), spacer());

  const w = CONTENT_W / 4;
  const det = report.details ?? {};
  out.push(new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [w, w, w, w],
    borders: allBorders,
    rows: [
      new TableRow({ children: ['Fecha', 'Revisión', 'Preparado por', 'Revisado / V°B°'].map(l => cell(l, w, { shade: 'DCE6F1', bold: true, align: AlignmentType.CENTER })) }),
      new TableRow({ children: [
        cell(formatDateCL(report.date) || '—', w, { align: AlignmentType.CENTER }),
        cell(`Rev. ${det.revisionNumber || '00'}`, w, { align: AlignmentType.CENTER }),
        cell(issuer.personName || '—', w, { align: AlignmentType.CENTER }),
        cell(det.reviewerName || '—', w, { align: AlignmentType.CENTER }),
      ] }),
      new TableRow({ children: [
        cell('', w), cell('', w),
        cell(issuer.licenseClass ? `Instalador Eléctrico Clase ${issuer.licenseClass}` : issuer.companyName, w, { italics: true, align: AlignmentType.CENTER }),
        cell(det.reviewerRole || '', w, { italics: true, align: AlignmentType.CENTER }),
      ] }),
    ],
  }));
  out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240 }, children: [new TextRun({ text: [issuer.companyName, issuer.companyRut && `RUT ${issuer.companyRut}`].filter(Boolean).join(' · '), size: 18, color: '595959' })] }));
  out.push(pageBreak());
  return out;
}

function docxIndex(d: PreparedData): (Paragraph | Table)[] {
  const det = d.report.details ?? {};
  return [
    h1('CONTROL DE REVISIONES'),
    dataTable(
      [{ label: 'Rev.', w: 900 }, { label: 'Fecha', w: 1400 }, { label: 'Descripción del cambio', w: 3770 }, { label: 'Elaboró', w: 1500 }, { label: 'Revisó', w: 1500 }],
      [[det.revisionNumber || '00', formatDateCL(d.report.date), 'Emisión inicial del informe', d.issuer.personName, det.reviewerName || '']],
      '',
    ),
    h1('ÍNDICE'),
    // Word pide actualizar los campos al abrir (features.updateFields) y rellena el índice.
    new TableOfContents('Índice', { hyperlink: true, headingStyleRange: '1-2' }),
    pageBreak(),
  ];
}

function docxSection(d: PreparedData, key: SectionKey): (Paragraph | Table)[] {
  const { report, issuer } = d;
  const n = sectionNumber(d, key);
  const det = report.details ?? {};
  const title = h1(sectionTitle(d, key));

  switch (key) {
    case 'generalidades': {
      if (report.type === 'imagenes') return [title, keyValueTable(generalRows(d)), spacer(), para(report.objective || '')];
      return [
        title,
        h2(`${n}.1 Objetivo del informe`), para(report.objective || '', '[Objetivo del informe]'),
        h2(`${n}.2 Alcance`), para(report.scope || '', '[Alcance]'),
        h2(`${n}.3 Antecedentes del cliente y de la instalación`), keyValueTable(generalRows(d)),
        h2(`${n}.4 Normas y estándares aplicables`),
        bullet('Ley General de Servicios Eléctricos y normativa vigente de la Superintendencia de Electricidad y Combustibles (SEC).'),
        ...report.norms.map(norm => bullet(norm)),
      ];
    }
    case 'instrumentos': {
      const inst = report.instruments.filter(i => i.selected);
      return [
        title,
        para('Se deja constancia de los instrumentos empleados y de su certificado de calibración vigente.'),
        dataTable(
          [{ label: 'Instrumento', w: 2700 }, { label: 'Marca / modelo', w: 2400 }, { label: 'N° de serie', w: 1970 }, { label: 'Calibración', w: 2000 }],
          inst.map(i => [i.name, i.model, i.serialNumber || '', formatDateCL(i.calibrationDate)]),
          'No se registraron instrumentos.',
        ),
      ];
    }
    case 'inspeccion': {
      const out: (Paragraph | Table)[] = [title];
      out.push(h2(`${n}.1 Descripción del inmueble y de la instalación existente`), para(det.buildingDescription || '', '[Descripción del inmueble, pisos, ubicación del empalme y tableros.]'));
      out.push(h2(`${n}.2 Planta o imagen de emplazamiento`), imageParagraph(d.plant, 560, 360, '[No se cargó una planta o imagen de emplazamiento.]'));
      out.push(h2(`${n}.3 Observaciones`));
      out.push(para('Cada hallazgo indica la exigencia normativa incumplida y su nivel de criticidad.'));
      const cols = [{ label: 'N°', w: 600 }, { label: 'Observación / hallazgo', w: 5070 }, { label: 'Norma de referencia', w: 2000 }, { label: 'Criticidad', w: 1400 }];
      if (report.type === 'inicial' && report.observations.some(o => o.group)) {
        const groups = Array.from(new Set(report.observations.map(o => o.group || 'General')));
        groups.forEach(g => {
          out.push(new Paragraph({ spacing: { before: 160, after: 80 }, children: [new TextRun({ text: g, bold: true, color: '1F3864' })] }));
          out.push(dataTable(cols, observationRows(report.observations.filter(o => (o.group || 'General') === g)), '', severityColor));
        });
      } else {
        out.push(dataTable(cols, observationRows(report.observations), 'No se registraron observaciones.', severityColor));
      }
      return out;
    }
    case 'trabajos':
      return [
        title,
        para(report.type === 'inicial' ? 'Trabajos necesarios para normalizar la instalación según las observaciones indicadas.' : `Detalle de las intervenciones realizadas para levantar las observaciones señaladas en el punto ${sectionNumber(d, 'inspeccion')}.`),
        dataTable([{ label: 'N°', w: 600 }, { label: 'Descripción del trabajo', w: 5270 }, { label: 'Grupo', w: 1700 }, { label: 'Estado', w: 1500 }], worksRows(report), 'No se registraron trabajos.'),
        h2(`${n}.1 Materiales principales utilizados`),
        para(det.materialsPrincipales || '', '[Marca, sección de conductores, capacidad de protecciones y certificación SEC de cada material.]'),
      ];
    case 'memoria': {
      const loads = det.loadCircuits?.length ? summarizeLoads(det.loadCircuits) : null;
      return [
        title,
        h2(`${n}.1 Cuadro de cargas y cálculo justificativo`),
        dataTable(
          [{ label: 'Circuito', w: 2470 }, { label: 'Fases', w: 700 }, { label: 'Potencia (W)', w: 1200 }, { label: 'Corriente (A)', w: 1200 }, { label: 'Conductor (mm²)', w: 1300 }, { label: 'Protección', w: 1100 }, { label: 'ΔV (%)', w: 1100 }],
          loadRows(report),
          'No se registró cuadro de cargas.',
        ),
        ...(loads && loads.totalW ? [para(`Potencia total instalada: ${loads.totalW.toLocaleString('es-CL')} W (${loads.totalKw.toFixed(2).replace('.', ',')} kW). Corriente de diseño I = P / (V·cos φ) con V = 220 V monofásico y I = P / (√3·380 V·cos φ) trifásico; caída de tensión con ρ Cu = 0,018 Ω·mm²/m, límite 3 %.`)] : []),
        h2(`${n}.2 Esquema unilineal`),
        imageParagraph(d.schema, 600, 420, '[No se cargó un esquema unilineal.]'),
        ...(d.calc ? [h2(`${n}.3 Cálculos adjuntos`), imageParagraph(d.calc, 600, 420, '')] : []),
      ];
    }
    case 'ensayos': {
      const out: (Paragraph | Table)[] = [title];
      const types: TestType[] = ['continuidad', 'aislacion', 'tierra', 'bucle', 'diferencial'];
      types.forEach((type, i) => {
        const rows = testsOf(report, type);
        out.push(h2(`${n}.${i + 1} ${TEST_LABELS[type]}`), para(TEST_METHOD_TEXT[type]));
        out.push(dataTable(
          [{ label: 'Circuito / punto de medición', w: 3070 }, { label: 'Valor medido', w: 2000 }, { label: 'Criterio', w: 2200 }, { label: 'Resultado', w: 1800 }],
          rows.map(t => [t.circuit || t.label, t.value ? `${t.value} ${t.unit}` : '—', criterionLabel(t), resultLabel(t)]),
          'Ensayo no registrado.',
          resultColor,
        ));
        if (type === 'tierra' && (det.groundingMethod || det.groundingDistanceC || det.groundingSoil)) {
          out.push(spacer(), keyValueTable([
            ['Método', det.groundingMethod || 'Caída de potencial, configuración de tres electrodos'],
            ['Distancia electrodo C', det.groundingDistanceC ? `${det.groundingDistanceC} m` : ''],
            ['Distancia electrodo P (62 %)', det.groundingDistanceP ? `${det.groundingDistanceP} m` : ''],
            ['Tipo de terreno / condición', det.groundingSoil || ''],
          ]));
        }
      });
      return out;
    }
    case 'fotos': {
      const out: (Paragraph | Table)[] = [title];
      if (!d.photos.length) return [...out, para('', 'No se registraron fotografías.')];
      const half = CONTENT_W / 2;
      for (let i = 0; i < d.photos.length; i += 2) {
        const pair = d.photos.slice(i, i + 2);
        const cells = pair.map((p, k) => new TableCell({
          width: { size: half, type: WidthType.DXA },
          margins: { top: 80, bottom: 80, left: 80, right: 80 },
          children: [
            imageParagraph(p.image, 280, 210, '(Imagen no disponible)'),
            new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `FOTO N° ${i + k + 1}${p.caption ? ` – ${p.caption.toUpperCase()}` : ''}`, bold: true, size: 17 })] }),
          ],
        }));
        while (cells.length < 2) cells.push(new TableCell({ width: { size: half, type: WidthType.DXA }, children: [new Paragraph('')] }));
        out.push(new Table({ width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: [half, half], borders: allBorders, rows: [new TableRow({ cantSplit: true, children: cells })] }));
      }
      return out;
    }
    case 'conclusiones':
      return [
        title,
        ...d.conclusions.split('\n').filter(Boolean).map(p => para(p)),
        h2(`${n}.1 Recomendaciones y trabajos pendientes`),
        ...d.recommendations.map(r => bullet(r)),
      ];
    case 'declaracion':
      return [title, para('Se deja constancia de que las observaciones y trabajos señalados en el presente informe corresponden al estado verificado de la instalación a la fecha de inspección. La ejecución o postergación de las mejoras indicadas, así como el uso posterior de la instalación, son de responsabilidad del propietario o mandante, conforme a la normativa vigente de la Superintendencia de Electricidad y Combustibles (SEC).')];
    case 'firmas': {
      const half = CONTENT_W / 2;
      const sign = (img: LoadedImage | null, name: string, roles: string[]) => new TableCell({
        width: { size: half, type: WidthType.DXA },
        children: [
          img ? imageParagraph(img, 180, 70, '') : new Paragraph({ spacing: { before: 700 }, children: [] }),
          cellPara([new TextRun({ text: '______________________________' })], AlignmentType.CENTER),
          cellPara([new TextRun({ text: name || '[Nombre]', bold: true })], AlignmentType.CENTER),
          ...roles.filter(Boolean).map(role => cellPara([new TextRun({ text: role, size: 18 })], AlignmentType.CENTER)),
        ],
      });
      return [
        title, spacer(),
        new Table({
          width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: [half, half],
          borders: { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } },
          rows: [new TableRow({ children: [
            sign(d.signature, issuer.personName, [issuer.licenseClass && `Instalador Eléctrico Clase ${issuer.licenseClass}`, issuer.personRut && `RUT ${issuer.personRut}`, issuer.companyName].filter(Boolean) as string[]),
            sign(null, det.reviewerName || '', [det.reviewerRole || 'Revisor / mandante']),
          ] }), ...(det.clientSignature ? [new TableRow({ children: [
            sign(d.clientSignature, det.clientSignature.name, [det.clientSignature.rut ? `RUT ${det.clientSignature.rut}` : '', `Recibe conforme · ${formatDateCL(det.clientSignature.signedAt)}`].filter(Boolean)),
            new TableCell({ width: { size: half, type: WidthType.DXA }, children: [new Paragraph('')] }),
          ] })] : [])],
        }),
      ];
    }
  }
}

async function buildDocx(d: PreparedData): Promise<Blob> {
  const { report, issuer } = d;
  const children: (Paragraph | Table)[] = [...docxCover(d)];
  if (d.options.includeIndex && report.type !== 'imagenes') children.push(...docxIndex(d));
  d.plan.forEach(({ key }, i) => {
    if (i > 0 && (key === 'ensayos' || key === 'fotos' || key === 'memoria')) children.push(pageBreak());
    children.push(...docxSection(d, key));
  });

  const header = new Header({
    children: [new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: GRIS, space: 4 } },
      tabStops: [{ type: 'right' as const, position: CONTENT_W }],
      children: [
        new TextRun({ text: issuer.companyName, bold: true, color: AZUL, size: 16 }),
        new TextRun({ text: `\t${reportTitle(report)} – Rev. ${report.details?.revisionNumber || '00'}`, color: GRIS, size: 16 }),
      ],
    })],
  });
  const footer = new Footer({
    children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: 'Página ', color: GRIS, size: 16 }),
        new TextRun({ children: [PageNumber.CURRENT], color: GRIS, size: 16 }),
        new TextRun({ text: ' de ', color: GRIS, size: 16 }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], color: GRIS, size: 16 }),
      ],
    })],
  });

  const document = new Document({
    creator: issuer.companyName,
    title: reportTitle(report),
    styles: {
      default: { document: { run: { font: 'Calibri', size: 21 }, paragraph: { spacing: { line: 276, after: 100 } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { bold: true, color: AZUL, size: 28 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { bold: true, color: AZUL, size: 24 } },
      ],
    },
    numbering: { config: [{ reference: 'vinetas', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    features: { updateFields: true },
    sections: [{
      properties: { titlePage: true, page: { size: { width: 11906, height: 16838 }, margin: { top: 1200, right: 1418, bottom: 1200, left: 1418 } } },
      headers: { default: header, first: new Header({ children: [] }) },
      footers: { default: footer, first: new Footer({ children: [] }) },
      children,
    }],
  });
  return Packer.toBlob(document);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

type RGB = [number, number, number];
const BLUE: RGB = [31, 78, 121];
const INK: RGB = [33, 37, 41];
const GREY: RGB = [120, 120, 120];

class PdfWriter {
  pdf = makePdfUnicodeSafe(new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }));
  y = 22;
  readonly W = 210;
  readonly M = 16;
  readonly bottom = 280;
  toc: { title: string; page: number; level: 1 | 2 }[] = [];

  get width() { return this.W - 2 * this.M; }
  page() { return this.pdf.getNumberOfPages(); }
  newPage() { this.pdf.addPage(); this.y = 22; }
  ensure(h: number) { if (this.y + h > this.bottom) this.newPage(); }

  text(text: string, opts: { size?: number; bold?: boolean; italic?: boolean; color?: RGB; align?: 'left' | 'center' | 'justify'; indent?: number; lineH?: number } = {}) {
    const size = opts.size ?? 9.5;
    const lineH = opts.lineH ?? size * 0.48;
    this.pdf.setFont('helvetica', opts.bold && opts.italic ? 'bolditalic' : opts.bold ? 'bold' : opts.italic ? 'italic' : 'normal');
    this.pdf.setFontSize(size);
    this.pdf.setTextColor(...(opts.color ?? INK));
    const indent = opts.indent ?? 0;
    const lines = this.pdf.splitTextToSize(text, this.width - indent) as string[];
    lines.forEach(line => {
      this.ensure(lineH);
      if (opts.align === 'center') this.pdf.text(line, this.W / 2, this.y, { align: 'center' });
      else this.pdf.text(line, this.M + indent, this.y);
      this.y += lineH;
    });
  }

  h1(title: string) {
    this.ensure(22);
    this.y += 3;
    this.toc.push({ title, page: this.page(), level: 1 });
    this.text(title, { size: 13, bold: true, color: BLUE });
    this.pdf.setDrawColor(...BLUE);
    this.pdf.setLineWidth(0.5);
    this.pdf.line(this.M, this.y - 2.5, this.W - this.M, this.y - 2.5);
    this.y += 3;
  }

  h2(title: string) {
    this.ensure(16);
    this.y += 2;
    this.toc.push({ title, page: this.page(), level: 2 });
    this.text(title, { size: 10.5, bold: true, color: BLUE });
    this.y += 1;
  }

  bullet(text: string) {
    this.pdf.setFont('helvetica', 'normal');
    this.ensure(5);
    this.pdf.setTextColor(...INK);
    this.pdf.text('•', this.M + 2, this.y);
    this.text(text, { indent: 6 });
  }

  table(cols: { label: string; w: number }[], rows: string[][], emptyMessage: string, colorize?: (row: string[], col: number) => RGB | undefined) {
    const total = cols.reduce((s, c) => s + c.w, 0);
    const widths = cols.map(c => (c.w / total) * this.width);
    const fontSize = 8;
    const lineH = 3.6;
    const heightOf = (cells: string[]) => {
      this.pdf.setFontSize(fontSize);
      return Math.max(...cells.map((c, i) => (this.pdf.splitTextToSize(c || '', widths[i] - 3) as string[]).length)) * lineH + 3;
    };
    const drawRow = (cells: string[], header: boolean) => {
      const h = heightOf(cells);
      let x = this.M;
      cells.forEach((c, i) => {
        if (header) { this.pdf.setFillColor(220, 230, 241); this.pdf.rect(x, this.y, widths[i], h, 'F'); }
        this.pdf.setDrawColor(190, 190, 190);
        this.pdf.setLineWidth(0.2);
        this.pdf.rect(x, this.y, widths[i], h, 'S');
        this.pdf.setFont('helvetica', header ? 'bold' : 'normal');
        this.pdf.setFontSize(fontSize);
        this.pdf.setTextColor(...(header ? [31, 56, 100] as RGB : colorize?.(cells, i) ?? INK));
        this.pdf.text(this.pdf.splitTextToSize(c || '', widths[i] - 3) as string[], x + 1.5, this.y + 3.8);
        x += widths[i];
      });
      this.y += h;
    };
    this.ensure(heightOf(cols.map(c => c.label)) + 8);
    drawRow(cols.map(c => c.label), true);
    if (!rows.length) {
      this.y += 4;
      this.text(emptyMessage, { italic: true, color: GREY, size: 8.5 });
      this.y += 1;
      return;
    }
    rows.forEach(row => {
      if (this.y + heightOf(row) > this.bottom) { this.newPage(); drawRow(cols.map(c => c.label), true); }
      drawRow(row, false);
    });
    this.y += 4;
  }

  keyValue(rows: [string, string][]) {
    this.table([{ label: 'Antecedente', w: 38 }, { label: 'Detalle', w: 62 }], rows.map(([k, v]) => [k, v || 'Sin especificar']), '');
  }

  image(img: LoadedImage | null, maxW: number, maxH: number, fallback: string, x?: number) {
    if (!img) { this.text(fallback, { italic: true, color: GREY, size: 8.5 }); return; }
    const size = fitInside(img.width, img.height, maxW, maxH);
    this.ensure(size.height + 4);
    this.pdf.addImage(img.dataUrl, img.type === 'png' ? 'PNG' : 'JPEG', x ?? (this.W - size.width) / 2, this.y, size.width, size.height, undefined, 'FAST');
    this.y += size.height + 4;
  }
}

const pdfSeverity = (row: string[], col: number): RGB | undefined => (col === 3 ? (row[3] === 'Alta' ? [192, 0, 0] : row[3] === 'Media' ? [178, 107, 0] : undefined) : undefined);
const pdfResult = (row: string[], col: number): RGB | undefined => (col === row.length - 1 ? (row[col] === 'Conforme' ? [46, 125, 50] : row[col] === 'No conforme' ? [192, 0, 0] : undefined) : undefined);

function pdfSection(w: PdfWriter, d: PreparedData, key: SectionKey) {
  const { report, issuer } = d;
  const n = sectionNumber(d, key);
  const det = report.details ?? {};
  w.h1(sectionTitle(d, key));

  switch (key) {
    case 'generalidades':
      if (report.type === 'imagenes') { w.keyValue(generalRows(d)); if (report.objective) w.text(report.objective); return; }
      w.h2(`${n}.1 Objetivo del informe`); w.text(report.objective || '[Objetivo del informe]', { italic: !report.objective, color: report.objective ? INK : GREY });
      w.h2(`${n}.2 Alcance`); w.text(report.scope || '[Alcance]', { italic: !report.scope, color: report.scope ? INK : GREY });
      w.h2(`${n}.3 Antecedentes del cliente y de la instalación`); w.keyValue(generalRows(d));
      w.h2(`${n}.4 Normas y estándares aplicables`);
      w.bullet('Ley General de Servicios Eléctricos y normativa vigente de la Superintendencia de Electricidad y Combustibles (SEC).');
      report.norms.forEach(norm => w.bullet(norm));
      return;
    case 'instrumentos':
      w.text('Se deja constancia de los instrumentos empleados y de su certificado de calibración vigente.');
      w.y += 2;
      w.table([{ label: 'Instrumento', w: 30 }, { label: 'Marca / modelo', w: 27 }, { label: 'N° de serie', w: 21 }, { label: 'Calibración', w: 22 }],
        report.instruments.filter(i => i.selected).map(i => [i.name, i.model, i.serialNumber || '', formatDateCL(i.calibrationDate)]), 'No se registraron instrumentos.');
      return;
    case 'inspeccion': {
      w.h2(`${n}.1 Descripción del inmueble y de la instalación existente`);
      w.text(det.buildingDescription || '[Descripción del inmueble, pisos, ubicación del empalme y tableros.]', { italic: !det.buildingDescription, color: det.buildingDescription ? INK : GREY });
      w.h2(`${n}.2 Planta o imagen de emplazamiento`);
      w.image(d.plant, 170, 110, '[No se cargó una planta o imagen de emplazamiento.]');
      w.h2(`${n}.3 Observaciones`);
      const cols = [{ label: 'N°', w: 6 }, { label: 'Observación / hallazgo', w: 56 }, { label: 'Norma', w: 23 }, { label: 'Criticidad', w: 15 }];
      if (report.type === 'inicial' && report.observations.some(o => o.group)) {
        Array.from(new Set(report.observations.map(o => o.group || 'General'))).forEach(g => {
          w.text(g, { bold: true, color: [31, 56, 100] });
          w.y += 1;
          w.table(cols, observationRows(report.observations.filter(o => (o.group || 'General') === g)), '', pdfSeverity);
        });
      } else {
        w.table(cols, observationRows(report.observations), 'No se registraron observaciones.', pdfSeverity);
      }
      return;
    }
    case 'trabajos':
      w.text(report.type === 'inicial' ? 'Trabajos necesarios para normalizar la instalación según las observaciones indicadas.' : `Detalle de las intervenciones realizadas para levantar las observaciones señaladas en el punto ${sectionNumber(d, 'inspeccion')}.`);
      w.y += 2;
      w.table([{ label: 'N°', w: 6 }, { label: 'Descripción del trabajo', w: 58 }, { label: 'Grupo', w: 20 }, { label: 'Estado', w: 16 }], worksRows(report), 'No se registraron trabajos.');
      w.h2(`${n}.1 Materiales principales utilizados`);
      w.text(det.materialsPrincipales || '[Marca, sección de conductores, capacidad de protecciones y certificación SEC de cada material.]', { italic: !det.materialsPrincipales, color: det.materialsPrincipales ? INK : GREY });
      return;
    case 'memoria': {
      w.h2(`${n}.1 Cuadro de cargas y cálculo justificativo`);
      w.table([{ label: 'Circuito', w: 26 }, { label: 'Fases', w: 8 }, { label: 'P (W)', w: 13 }, { label: 'I (A)', w: 12 }, { label: 'Conductor (mm²)', w: 15 }, { label: 'Protección', w: 13 }, { label: 'ΔV (%)', w: 13 }], loadRows(report), 'No se registró cuadro de cargas.');
      const loads = det.loadCircuits?.length ? summarizeLoads(det.loadCircuits) : null;
      if (loads && loads.totalW) w.text(`Potencia total instalada: ${loads.totalW.toLocaleString('es-CL')} W (${loads.totalKw.toFixed(2).replace('.', ',')} kW). I = P/(V·cos φ) con 220 V monofásico; I = P/(√3·380 V·cos φ) trifásico; ΔV con ρ Cu = 0,018 Ω·mm²/m, límite 3 %.`, { size: 8.5, color: [80, 80, 80] });
      w.h2(`${n}.2 Esquema unilineal`);
      w.image(d.schema, 178, 140, '[No se cargó un esquema unilineal.]');
      if (d.calc) { w.h2(`${n}.3 Cálculos adjuntos`); w.image(d.calc, 178, 140, ''); }
      return;
    }
    case 'ensayos': {
      const types: TestType[] = ['continuidad', 'aislacion', 'tierra', 'bucle', 'diferencial'];
      types.forEach((type, i) => {
        w.h2(`${n}.${i + 1} ${TEST_LABELS[type]}`);
        w.text(TEST_METHOD_TEXT[type], { size: 8.5 });
        w.y += 1.5;
        w.table([{ label: 'Circuito / punto de medición', w: 34 }, { label: 'Valor medido', w: 20 }, { label: 'Criterio', w: 26 }, { label: 'Resultado', w: 20 }],
          testsOf(report, type).map(t => [t.circuit || t.label, t.value ? `${t.value} ${t.unit}` : '—', criterionLabel(t), resultLabel(t)]), 'Ensayo no registrado.', pdfResult);
        if (type === 'tierra' && (det.groundingMethod || det.groundingDistanceC || det.groundingSoil)) {
          w.keyValue([
            ['Método', det.groundingMethod || 'Caída de potencial, configuración de tres electrodos'],
            ['Distancia electrodo C', det.groundingDistanceC ? `${det.groundingDistanceC} m` : ''],
            ['Distancia electrodo P (62 %)', det.groundingDistanceP ? `${det.groundingDistanceP} m` : ''],
            ['Tipo de terreno / condición', det.groundingSoil || ''],
          ]);
        }
      });
      return;
    }
    case 'fotos': {
      if (!d.photos.length) { w.text('No se registraron fotografías.', { italic: true, color: GREY }); return; }
      const colW = (w.width - 6) / 2;
      const boxH = 64;
      for (let i = 0; i < d.photos.length; i += 2) {
        w.ensure(boxH + 14);
        const pair = d.photos.slice(i, i + 2);
        pair.forEach((p, k) => {
          const x = w.M + k * (colW + 6);
          w.pdf.setDrawColor(200, 200, 200);
          w.pdf.rect(x, w.y, colW, boxH + 11);
          if (p.image) {
            const s = fitInside(p.image.width, p.image.height, colW - 4, boxH - 2);
            w.pdf.addImage(p.image.dataUrl, p.image.type === 'png' ? 'PNG' : 'JPEG', x + (colW - s.width) / 2, w.y + 2 + (boxH - 2 - s.height) / 2, s.width, s.height, undefined, 'FAST');
          }
          w.pdf.setFont('helvetica', 'bold');
          w.pdf.setFontSize(7.5);
          w.pdf.setTextColor(...INK);
          w.pdf.text(w.pdf.splitTextToSize(`FOTO N° ${i + k + 1}${p.caption ? ` – ${p.caption.toUpperCase()}` : ''}`, colW - 4) as string[], x + colW / 2, w.y + boxH + 4, { align: 'center' });
        });
        w.y += boxH + 15;
      }
      return;
    }
    case 'conclusiones':
      d.conclusions.split('\n').filter(Boolean).forEach(p => { w.text(p); w.y += 1.5; });
      w.h2(`${n}.1 Recomendaciones y trabajos pendientes`);
      d.recommendations.forEach(r => w.bullet(r));
      return;
    case 'declaracion':
      w.text('Se deja constancia de que las observaciones y trabajos señalados en el presente informe corresponden al estado verificado de la instalación a la fecha de inspección. La ejecución o postergación de las mejoras indicadas, así como el uso posterior de la instalación, son de responsabilidad del propietario o mandante, conforme a la normativa vigente de la Superintendencia de Electricidad y Combustibles (SEC).');
      return;
    case 'firmas': {
      w.ensure(50);
      const colW = w.width / 2;
      let top = w.y + 4;
      const block = (x: number, img: LoadedImage | null, name: string, roles: string[]) => {
        let y = top;
        if (img) {
          const s = fitInside(img.width, img.height, 50, 20);
          w.pdf.addImage(img.dataUrl, img.type === 'png' ? 'PNG' : 'JPEG', x + (colW - s.width) / 2, y + 20 - s.height, s.width, s.height);
        }
        y += 23;
        w.pdf.setDrawColor(80, 80, 80);
        w.pdf.line(x + 12, y, x + colW - 12, y);
        w.pdf.setFont('helvetica', 'bold'); w.pdf.setFontSize(9); w.pdf.setTextColor(...INK);
        w.pdf.text(name || '[Nombre]', x + colW / 2, y + 5, { align: 'center' });
        w.pdf.setFont('helvetica', 'normal'); w.pdf.setFontSize(8);
        roles.filter(Boolean).forEach((r, i) => w.pdf.text(r, x + colW / 2, y + 9.5 + i * 4, { align: 'center' }));
      };
      block(w.M, d.signature, issuer.personName, [issuer.licenseClass ? `Instalador Eléctrico Clase ${issuer.licenseClass}` : '', issuer.personRut ? `RUT ${issuer.personRut}` : '', issuer.companyName]);
      block(w.M + colW, null, det.reviewerName || '', [det.reviewerRole || 'Revisor / mandante']);
      w.y = top + 45;
      if (det.clientSignature) {
        w.ensure(50);
        top = w.y + 4;
        const cs = det.clientSignature;
        block(w.M, d.clientSignature, cs.name, [cs.rut ? `RUT ${cs.rut}` : '', `Recibe conforme · ${formatDateCL(cs.signedAt)}`]);
        w.y = top + 45;
      }
    }
  }
}

async function buildPdf(d: PreparedData): Promise<Blob> {
  const { report, issuer } = d;
  const w = new PdfWriter();
  const pdf = w.pdf;
  const det = report.details ?? {};

  // Portada
  w.y = 22;
  if (d.logo) w.image(d.logo, 60, 22, '');
  w.y = Math.max(w.y + 6, 50);
  w.text(reportTypeLabel(report.type), { size: 17, bold: true, color: BLUE, align: 'center', lineH: 8 });
  w.text('INSTALACIÓN ELÉCTRICA', { size: 12, bold: true, color: BLUE, align: 'center', lineH: 7 });
  w.y += 6;
  w.text(reportTitle(report).toUpperCase(), { size: 13, bold: true, align: 'center', lineH: 6.5 });
  w.y += 2;
  w.text(ubicacion(report) || '[Dirección – Comuna – Región]', { align: 'center', size: 10 });
  if (coordenadas(report)) w.text(`Coordenadas: ${coordenadas(report)}`, { align: 'center', size: 8.5, color: [90, 90, 90] });
  if (report.installationType) w.text(report.installationType, { align: 'center', italic: true, size: 10 });
  w.y += 5;
  if (d.cover) {
    const s = fitInside(d.cover.width, d.cover.height, 160, Math.min(100, 232 - w.y));
    pdf.addImage(d.cover.dataUrl, d.cover.type === 'png' ? 'PNG' : 'JPEG', (w.W - s.width) / 2, w.y, s.width, s.height, undefined, 'FAST');
    w.y += s.height + 6;
  } else {
    w.text('[Fotografía de fachada principal]', { italic: true, color: GREY, align: 'center' });
    w.y += 4;
  }
  w.y = Math.max(w.y, 238);
  w.table(
    [{ label: 'Fecha', w: 25 }, { label: 'Revisión', w: 25 }, { label: 'Preparado por', w: 25 }, { label: 'Revisado / V°B°', w: 25 }],
    [[formatDateCL(report.date) || '—', `Rev. ${det.revisionNumber || '00'}`, [issuer.personName, issuer.licenseClass && `Clase ${issuer.licenseClass}`].filter(Boolean).join('\n') || '—', [det.reviewerName, det.reviewerRole].filter(Boolean).join('\n') || '—']],
    '',
  );
  w.text([issuer.companyName, issuer.companyRut && `RUT ${issuer.companyRut}`].filter(Boolean).join(' · '), { align: 'center', size: 8, color: [90, 90, 90] });

  // Índice (se rellena al final con las páginas reales)
  let indexPage = 0;
  if (d.options.includeIndex && report.type !== 'imagenes') {
    w.newPage();
    indexPage = w.page();
  }

  d.plan.forEach(({ key }, i) => {
    if (i === 0 || key === 'ensayos' || key === 'fotos' || key === 'memoria' || key === 'conclusiones') w.newPage();
    pdfSection(w, d, key);
  });

  if (indexPage) {
    pdf.setPage(indexPage);
    let y = 24;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13); pdf.setTextColor(...BLUE);
    pdf.text('ÍNDICE', w.M, y);
    pdf.setDrawColor(...BLUE); pdf.line(w.M, y + 2, w.W - w.M, y + 2);
    y += 10;
    w.toc.forEach(entry => {
      if (y > 275) return;
      pdf.setFont('helvetica', entry.level === 1 ? 'bold' : 'normal');
      pdf.setFontSize(entry.level === 1 ? 9.5 : 8.5);
      pdf.setTextColor(...INK);
      const x = w.M + (entry.level === 2 ? 6 : 0);
      const label = pdf.splitTextToSize(entry.title, 150 - (x - w.M))[0] as string;
      pdf.text(label, x, y);
      const labelEnd = x + pdf.getTextWidth(label) + 2;
      const pageX = w.W - w.M;
      pdf.setTextColor(...GREY);
      const dotsWidth = pageX - 8 - labelEnd;
      if (dotsWidth > 4) pdf.text('.'.repeat(Math.floor(dotsWidth / pdf.getTextWidth('.'))), labelEnd, y);
      pdf.setTextColor(...INK);
      pdf.text(String(entry.page), pageX, y, { align: 'right' });
      y += entry.level === 1 ? 6.5 : 5.2;
    });
  }

  // Encabezado y pie (desde la página 2)
  const total = pdf.getNumberOfPages();
  for (let p = 2; p <= total; p += 1) {
    pdf.setPage(p);
    pdf.setDrawColor(191, 191, 191);
    pdf.setLineWidth(0.3);
    pdf.line(w.M, 13, w.W - w.M, 13);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(...BLUE);
    pdf.text(issuer.companyName, w.M, 10);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(128, 128, 128);
    pdf.text(`${reportTitle(report)} – Rev. ${det.revisionNumber || '00'}`.slice(0, 90), w.W - w.M, 10, { align: 'right' });
    pdf.line(w.M, 286, w.W - w.M, 286);
    pdf.text(`Página ${p} de ${total}`, w.W / 2, 291, { align: 'center' });
  }
  return pdf.output('blob');
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

export async function buildReportFile(report: Report, issuer: Issuer, format: 'pdf' | 'docx', options: ExportOptions): Promise<{ blob: Blob; filename: string }> {
  const prepared = await prepare(report, issuer, options);
  const blob = format === 'docx' ? await buildDocx(prepared) : await buildPdf(prepared);
  return { blob, filename: `${cleanFilename(options.filename)}.${format}` };
}
