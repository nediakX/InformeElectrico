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
  TableRow,
  TableOfContents,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import { jsPDF } from 'jspdf';
import { Report, UserProfile } from '../types';

export interface ExportOptions {
  includeIndex: boolean;
  includeCoverLogo: boolean;
  filename: string;
}

export type ExportCreator = Pick<UserProfile, 'name' | 'company' | 'rut' | 'licenseClass' | 'email' | 'phone'>;

/**
 * Campos adicionales que este generador puede aprovechar si existen en tu modelo `Report`,
 * pero que NO son obligatorios: si no están definidos, cada sección cae a un placeholder
 * (igual que en la plantilla en blanco), así que este archivo funciona sin tocar `../types`.
 * Cuando quieras que dejen de verse como placeholder, solo agrega estos campos al tipo `Report`.
 */
type ReportExt = Report & Partial<{
  objective: string;
  scope: string;
  meterNumber: string;
  distributorCompany: string;
  supplyType: string;
  installedPowerKw: string;
  voltageLevel: string;
  buildingDescription: string;
  materialsPrincipales: string;
  loadCircuits: Array<{ name: string; powerW?: string | number; currentA?: string | number; conductorMm2?: string; protection?: string; voltageDropPct?: string | number }>;
  groundingResistanceOhm: string;
  groundingInstrument: string;
  groundingMethod: string;
  groundingDistanceC: string;
  groundingDistanceP: string;
  groundingSoil: string;
  conclusions: string;
  recommendations: string[];
  reviewerName: string;
  reviewerRole: string;
  revisionNumber: string;
}>;

type ReportItemExt = Report['observations'][number] & Partial<{ norm: string; severity: string }>;
type InstrumentExt = Report['instruments'][number] & Partial<{ serialNumber: string; calibrationDue: string }>;
type TestExt = Report['tests'][number] & Partial<{ category: 'continuidad' | 'aislacion' | 'tierra' | 'diferencial' | 'luxometria'; criterion: string }>;

// ---------------------------------------------------------------------------
// Estilo compartido
// ---------------------------------------------------------------------------

const AZUL = '1F4E79';
const GRIS = '808080';
const PLACEHOLDER = '7F7F7F';
const CONTENT_W = 9026; // ancho útil A4 con márgenes de 2.5cm, en DXA
const A4_WIDTH_TWIP = 11906;
const A4_HEIGHT_TWIP = 16838;

const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const allBorders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };

type Align = (typeof AlignmentType)[keyof typeof AlignmentType];

const NA = 'Sin especificar';
const val = (v?: string | number | null, fallback = NA): string => (v === undefined || v === null || v === '' ? fallback : String(v));
const placeholder = (text: string) => new TextRun({ text, italics: true, color: PLACEHOLDER });

function cleanFilename(filename: string): string {
  const cleaned = filename.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_');
  return cleaned || 'informe_electrico';
}

function reportTitle(report: Report): string {
  return report.projectName.trim() || 'Informe eléctrico';
}

function reportTypeLabel(type: Report['type']): string {
  return type === 'verificacion' ? 'INFORME TÉCNICO DE VERIFICACIÓN' : type === 'inicial' ? 'INFORME TÉCNICO INICIAL' : 'INFORME DE REGISTRO FOTOGRÁFICO';
}

// ---------------------------------------------------------------------------
// Helpers DOCX
// ---------------------------------------------------------------------------

function h1(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 180 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: AZUL, space: 4 } },
    children: [new TextRun({ text, bold: true, color: AZUL, size: 28 })],
  });
}

function h2(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 260, after: 120 },
    children: [new TextRun({ text, bold: true, color: AZUL, size: 24 })],
  });
}

/** Párrafo "Etiqueta: valor" — valor real en texto normal, o placeholder en cursiva gris si falta. */
function campo(label: string, value?: string | number | null, fallback?: string): Paragraph {
  const hasValue = value !== undefined && value !== null && value !== '';
  return new Paragraph({
    spacing: { after: 80 },
    children: [
      new TextRun({ text: `${label} `, bold: true }),
      hasValue ? new TextRun({ text: String(value) }) : placeholder(fallback ?? `[${label.replace(/:$/, '')}]`),
    ],
  });
}

function bulletsConfig() {
  return {
    config: [{
      reference: 'vinetas',
      levels: [{
        level: 0,
        format: LevelFormat.BULLET,
        text: '\u2022',
        alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } },
      }],
    }],
  };
}

function bullet(text: string, isPlaceholder = false): Paragraph {
  return new Paragraph({
    numbering: { reference: 'vinetas', level: 0 },
    spacing: { after: 60 },
    children: [isPlaceholder ? placeholder(text) : new TextRun({ text })],
  });
}

function cellPara(children: TextRun[] | string, opts: { align?: Align } = {}): Paragraph {
  return new Paragraph({
    alignment: opts.align,
    spacing: { before: 60, after: 60 },
    children: Array.isArray(children) ? children : [new TextRun({ text: children, size: 20 })],
  });
}

function cell(content: Paragraph[] | string, opts: { width: number; shade?: string; bold?: boolean; align?: Align; italics?: boolean; color?: string; placeholder?: boolean } = { width: 0 }): TableCell {
  const paras = Array.isArray(content)
    ? content
    : [cellPara([new TextRun({
        text: opts.placeholder ? content : content,
        bold: opts.bold,
        italics: opts.italics || opts.placeholder,
        color: opts.placeholder ? PLACEHOLDER : opts.color,
        size: 20,
      })], { align: opts.align })];
  return new TableCell({
    width: { size: opts.width, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: opts.shade ? { type: ShadingType.CLEAR, fill: opts.shade, color: 'auto' } : undefined,
    children: paras,
  });
}

interface Col { label: string; w: number; }

/** Tabla con cabecera azul/gris y filas de datos; si no hay filas, agrega una fila con el mensaje `emptyMessage`. */
function dataTable(cols: Col[], rows: string[][], emptyMessage = 'No se registraron datos.'): Table {
  const head = new TableRow({
    tableHeader: true,
    children: cols.map(c => cell(c.label, { width: c.w, shade: 'F2F2F2', bold: true })),
  });
  const bodyRows = rows.length
    ? rows.map(row => new TableRow({ children: cols.map((c, i) => cell(row[i] ?? '', { width: c.w })) }))
    : [new TableRow({ children: [cell(emptyMessage, { width: cols.reduce((s, c) => s + c.w, 0), italics: true, color: PLACEHOLDER })] })];
  // Cuando la fila vacía debe fusionar todas las columnas, se arma la tabla aparte:
  if (!rows.length) {
    return new Table({
      width: { size: CONTENT_W, type: WidthType.DXA },
      columnWidths: cols.map(c => c.w),
      borders: allBorders,
      rows: [head, new TableRow({ children: [new TableCell({
        columnSpan: cols.length,
        width: { size: cols.reduce((s, c) => s + c.w, 0), type: WidthType.DXA },
        children: [cellPara([placeholder(emptyMessage)])],
      })] })],
    });
  }
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: cols.map(c => c.w),
    borders: allBorders,
    rows: [head, ...bodyRows],
  });
}

const spacer = () => new Paragraph({ children: [] });

// ---------------------------------------------------------------------------
// Datos derivados del Report
// ---------------------------------------------------------------------------

function ubicacion(report: Report): string {
  return [report.address, report.commune, report.region].filter(Boolean).join(', ');
}

function coordenadasGeograficas(report: Report): string {
  return [report.utmX, report.utmY].filter(Boolean).join(' ; ');
}

function itemsToRows(items: Report['observations'], estado?: string): string[][] {
  return items.map((item) => (estado ? [item.text, estado] : [item.text]));
}

// ---------------------------------------------------------------------------
// Construcción de secciones DOCX
// ---------------------------------------------------------------------------

async function buildCover(report: Report, creator: ExportCreator): Promise<(Paragraph | Table)[]> {
  const r = report as ReportExt;
  const coverImage = report.coverPhotoUrl ? await loadImage(report.coverPhotoUrl) : null;
  const coverPhoto = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [CONTENT_W],
    borders: allBorders,
    rows: [new TableRow({ children: [new TableCell({
      width: { size: CONTENT_W, type: WidthType.DXA },
      margins: { top: 160, bottom: 160, left: 160, right: 160 },
      children: coverImage
        ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: coverImage.data, transformation: { width: 430, height: 245 }, type: coverImage.type })] })]
        : [new Paragraph({ alignment: AlignmentType.CENTER, children: [placeholder('[Fotografía de fachada principal]')] })],
    })] })],
  });
  return [
    spacer(), spacer(), spacer(),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [new TextRun({ text: reportTypeLabel(report.type), bold: true, color: AZUL, size: 40 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
      children: [new TextRun({ text: 'INSTALACIÓN ELÉCTRICA', bold: true, color: AZUL, size: 30 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [new TextRun({ text: reportTitle(report).toUpperCase(), bold: true, size: 28 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: report.address
        ? [new TextRun({ text: [report.address, report.commune, report.region].filter(Boolean).join(' – '), size: 22 })]
        : [placeholder('[Dirección – Comuna – Región]')],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 320 },
      children: [new TextRun({ text: `Coordenadas geográficas: ${coordenadasGeograficas(report) || '[Latitud ; Longitud]'}`, size: 22 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 480 },
      children: [report.installationType
        ? new TextRun({ text: report.installationType, italics: true, size: 22 })
        : placeholder('[Tipo de instalación: casa habitación / local comercial / industrial]')],
    }),
    coverPhoto,
    spacer(),
    new Table({
      width: { size: CONTENT_W, type: WidthType.DXA },
      columnWidths: [2256, 2256, 2257, 2257],
      borders: allBorders,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cell('Fecha', { width: 2256, shade: 'F2F2F2', bold: true }),
            cell('Revisión', { width: 2256, shade: 'F2F2F2', bold: true }),
            cell('Preparado por', { width: 2257, shade: 'F2F2F2', bold: true }),
            cell('Revisado / V°B°', { width: 2257, shade: 'F2F2F2', bold: true }),
          ],
        }),
        new TableRow({
          children: [
            cell(report.date || '[DD.MM.AAAA]', { width: 2256, placeholder: !report.date }),
            cell(`Rev. ${r.revisionNumber ?? '00'}`, { width: 2256 }),
            cell(creator.name || '[Nombre]', { width: 2257, placeholder: !creator.name }),
            cell(r.reviewerName || '[Nombre]', { width: 2257, placeholder: !r.reviewerName }),
          ],
        }),
        new TableRow({
          children: [
            cell('', { width: 2256 }),
            cell('', { width: 2256 }),
            cell(`Instalador Eléctrico Clase ${creator.licenseClass || '[ ]'} / N° SEC: ${creator.rut || '[ ]'}`, { width: 2257, italics: true }),
            cell(r.reviewerRole || '[Cargo]', { width: 2257, placeholder: !r.reviewerRole }),
          ],
        }),
      ],
    }),
    new Paragraph({ children: [new PageBreak()] }),
  ];
}

function buildIndex(report: Report, creator: ExportCreator): (Paragraph | Table)[] {
  return [
    h1('CONTROL DE REVISIONES'),
    dataTable(
      [
        { label: 'Rev.', w: 1000 }, { label: 'Fecha', w: 1500 }, { label: 'Descripción del cambio', w: 3526 },
        { label: 'Elaboró', w: 1500 }, { label: 'Revisó', w: 1500 },
      ],
      [['00', report.date || '', 'Emisión inicial del informe', creator.name || '', '']],
    ),
    h1('ÍNDICE'),
    new TableOfContents('Tabla de contenido', { hyperlink: true, headingStyleRange: '1-2' }),
    spacer(),
    new Paragraph({ children: [placeholder('(Actualizar el índice en Word: clic derecho sobre la tabla → Actualizar campos)')] }),
    new Paragraph({ children: [new PageBreak()] }),
  ];
}

function buildGeneralidades(report: Report, creator: ExportCreator): (Paragraph | Table)[] {
  const r = report as ReportExt;
  return [
    h1('1. GENERALIDADES'),
    h2('1.1 Objetivo del informe'),
    new Paragraph({ children: [r.objective ? new TextRun({ text: r.objective }) : placeholder('[Indicar el propósito: verificar el estado de la instalación eléctrica existente, dejar constancia de los trabajos ejecutados y de los ensayos realizados, etc.]')] }),
    h2('1.2 Alcance'),
    new Paragraph({ children: [r.scope ? new TextRun({ text: r.scope }) : placeholder('[Describir qué recintos, tableros y circuitos quedan comprendidos en la verificación y cuáles quedan expresamente excluidos.]')] }),
    h2('1.3 Antecedentes del cliente y de la instalación'),
    campo('Propietario / mandante:', report.client),
    campo('RUT:', report.clientRut, '[XX.XXX.XXX-X]'),
    campo('Dirección de la instalación:', ubicacion(report) || undefined, '[Calle, número, comuna]'),
    campo('N° de empalme / cliente distribuidora:', r.meterNumber, '[N°]'),
    campo('Empresa distribuidora:', r.distributorCompany, '[Nombre]'),
    campo('Tipo de empalme:', r.supplyType, '[Monofásico / trifásico – capacidad en A]'),
    campo('Nivel de tensión:', r.voltageLevel, '[Baja tensión / Media tensión / Alta tensión]'),
    campo('Potencia instalada estimada:', r.installedPowerKw, '[kW]'),
    campo('Fecha de inspección:', report.date, '[DD.MM.AAAA]'),
    h2('1.4 Normas y estándares aplicables'),
    bullet('Ley 20.808 y normativa vigente de la Superintendencia de Electricidad y Combustibles (SEC).'),
    ...(report.norms.length
      ? report.norms.map(n => bullet(n))
      : [bullet('[Pliegos técnicos normativos RIC y NCh Elec. aplicables]', true)]),
  ];
}

function buildInstrumentos(report: Report): (Paragraph | Table)[] {
  const instrumentos = report.instruments.filter(i => i.selected) as InstrumentExt[];
  return [
    h1('2. INSTRUMENTOS UTILIZADOS'),
    new Paragraph({ spacing: { after: 180 }, children: [new TextRun({ text: 'Se deja constancia de los instrumentos empleados y de su certificado de calibración vigente (ver Anexo A).' })] }),
    dataTable(
      [
        { label: 'Instrumento', w: 2400 }, { label: 'Marca / Modelo', w: 1800 }, { label: 'N° de serie', w: 1700 },
        { label: 'Cert. calibración', w: 1600 }, { label: 'Vencimiento', w: 1526 },
      ],
      instrumentos.map(i => [i.name, i.model ?? '', i.serialNumber ?? '', i.calibrationDate ?? '', i.calibrationDue ?? '']),
      'No se registraron instrumentos.',
    ),
  ];
}

async function buildInspeccion(report: Report): Promise<(Paragraph | Table)[]> {
  const r = report as ReportExt;
  const obs = report.observations as ReportItemExt[];
  const plantImage = report.plantPhotoUrl ? await loadImage(report.plantPhotoUrl) : null;
  return [
    h1('3. INSPECCIÓN INICIAL'),
    h2('3.1 Descripción del inmueble y de la instalación existente'),
    new Paragraph({ children: [r.buildingDescription ? new TextRun({ text: r.buildingDescription }) : placeholder('[Número de pisos, distribución de recintos, ubicación del empalme, tablero general y tableros de distribución.]')] }),
    h2('3.2 Planta o imagen de emplazamiento'),
    plantImage
      ? new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: plantImage.data, transformation: { width: 430, height: 245 }, type: plantImage.type })] })
      : new Paragraph({ children: [placeholder('[No se cargó una planta o imagen de emplazamiento.]')] }),
    h2('3.3 Observaciones de la inspección inicial'),
    new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: 'Registrar cada hallazgo indicando la exigencia normativa incumplida y su nivel de criticidad.' })] }),
    dataTable(
      [
        { label: 'N°', w: 700 }, { label: 'Observación / hallazgo', w: 4426 },
        { label: 'Norma de referencia', w: 2100 }, { label: 'Criticidad', w: 1800 },
      ],
      obs.map((o, i) => [String(i + 1), o.text, o.norm ?? '', o.severity ?? '']),
      'No se registraron observaciones.',
    ),
  ];
}

function buildTrabajos(report: Report): (Paragraph | Table)[] {
  const filas: string[][] = [
    ...itemsToRows(report.worksRealized, 'Ejecutado'),
    ...itemsToRows(report.worksPending, 'Pendiente'),
    ...itemsToRows(report.worksTodo, 'Por realizar'),
  ];
  return [
    h1('4. TRABAJOS EJECUTADOS'),
    new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: 'Detalle de las intervenciones realizadas para levantar las observaciones señaladas en el punto 3.2.' })] }),
    dataTable(
      [{ label: 'N°', w: 700 }, { label: 'Descripción del trabajo', w: 4660 }, { label: 'Obs. que levanta', w: 2000 }, { label: 'Estado', w: 1666 }],
      filas.map((f, i) => [String(i + 1), f[0], '', f[1]]),
      'No se registraron trabajos.',
    ),
    h2('4.1 Materiales principales utilizados'),
    new Paragraph({ children: [(report as ReportExt).materialsPrincipales ? new TextRun({ text: (report as ReportExt).materialsPrincipales }) : placeholder('[Indicar marca, sección de conductores, capacidad de protecciones y certificación SEC de cada material.]')] }),
  ];
}

async function buildMemoriaCalculo(report: Report): Promise<(Paragraph | Table)[]> {
  const r = report as ReportExt;
  const circuitos = r.loadCircuits ?? [];
  const schemaImage = report.schemaUrl ? await loadImage(report.schemaUrl) : null;
  const calcImage = report.calcUrl ? await loadImage(report.calcUrl) : null;
  return [
    h1('5. MEMORIA DE CÁLCULO Y ESQUEMA UNILINEAL'),
    h2('5.1 Cálculo justificativo'),
    dataTable(
      [
        { label: 'Circuito', w: 2226 }, { label: 'Potencia (W)', w: 1400 }, { label: 'Corriente (A)', w: 1400 },
        { label: 'Conductor (mm²)', w: 1500 }, { label: 'Protección', w: 1400 }, { label: 'ΔV (%)', w: 1100 },
      ],
      circuitos.map(c => [c.name, val(c.powerW, ''), val(c.currentA, ''), c.conductorMm2 ?? '', c.protection ?? '', val(c.voltageDropPct, '')]),
      'No se registró memoria de cálculo.',
    ),
    h2('5.2 Esquema unilineal'),
    schemaImage
      ? new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 160 }, children: [new ImageRun({ data: schemaImage.data, transformation: { width: 500, height: 300 }, type: schemaImage.type })] })
      : new Paragraph({ children: [placeholder('[No se cargó un esquema unilineal.')] }),
    h2('5.3 Cálculos adjuntos'),
    calcImage
      ? new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 160 }, children: [new ImageRun({ data: calcImage.data, transformation: { width: 500, height: 300 }, type: calcImage.type })] })
      : new Paragraph({ children: [placeholder('[No se cargó una imagen de cálculos.')] }),
  ];
}

function testsByCategory(tests: TestExt[], category: TestExt['category']): TestExt[] {
  return tests.filter(t => t.category === category);
}

function buildEnsayos(report: Report): (Paragraph | Table)[] {
  const tests = report.tests as TestExt[];
  const continuidad = testsByCategory(tests, 'continuidad');
  const aislacion = testsByCategory(tests, 'aislacion');
  const tierra = testsByCategory(tests, 'tierra');
  const diferencial = testsByCategory(tests, 'diferencial');
  const luxometria = testsByCategory(tests, 'luxometria');
  const sinCategoria = tests.filter(t => !t.category);
  const r = report as ReportExt;

  const out: (Paragraph | Table)[] = [
    h1('6. PRUEBAS Y ENSAYOS'),
    h2('6.1 Continuidad de conductores'),
    new Paragraph({
      spacing: { after: 100 },
      children: [new TextRun({ text: 'Ensayo realizado con fuente de 4 V a 24 V en vacío, en corriente continua o alterna, con intensidad mínima de 0,2 A.' })],
    }),
    dataTable(
      [{ label: 'Circuito ensayado', w: 3026 }, { label: 'Valor medido (Ω)', w: 2000 }, { label: 'Criterio', w: 2000 }, { label: 'Resultado', w: 2000 }],
      continuidad.map(t => [t.label, val(t.value, ''), t.criterion ?? '', t.status === 'cumple' ? 'Conforme' : t.status === 'no_cumple' ? 'No conforme' : '']),
    ),
    h2('6.2 Resistencia de aislación'),
    dataTable(
      [{ label: 'Circuito / tablero', w: 3026 }, { label: 'Tensión de ensayo (V)', w: 2000 }, { label: 'Valor medido (MΩ)', w: 2000 }, { label: 'Resultado', w: 2000 }],
      aislacion.map(t => [t.label, t.unit ?? '', val(t.value, ''), t.status === 'cumple' ? 'Conforme' : t.status === 'no_cumple' ? 'No conforme' : '']),
    ),
    h2('6.3 Resistencia de puesta a tierra'),
    campo('Valor medido:', r.groundingResistanceOhm, '[__] Ω'),
    campo('Instrumento:', r.groundingInstrument, '[Marca / modelo]'),
    campo('Método:', r.groundingMethod, 'Caída de potencial, configuración de tres electrodos'),
    campo('Distancia electrodo C:', r.groundingDistanceC, '[__] m'),
    campo('Distancia electrodo P (62 %):', r.groundingDistanceP, '[__] m'),
    campo('Tipo de terreno / condición:', r.groundingSoil, '[__]'),
    h2('6.4 Protecciones diferenciales'),
    dataTable(
      [{ label: 'Tablero / circuito', w: 3026 }, { label: 'IΔn (mA)', w: 2000 }, { label: 'Tiempo de disparo (ms)', w: 2000 }, { label: 'Resultado', w: 2000 }],
      diferencial.map(t => [t.label, t.unit ?? '', val(t.value, ''), t.status === 'cumple' ? 'Conforme' : t.status === 'no_cumple' ? 'No conforme' : '']),
    ),
    h2('6.5 Medición de niveles de iluminación (luxometría)'),
    dataTable(
      [{ label: 'Recinto', w: 3026 }, { label: 'Lux medidos', w: 2000 }, { label: 'Lux exigidos', w: 2000 }, { label: 'Resultado', w: 2000 }],
      luxometria.map(t => [t.label, val(t.value, ''), t.criterion ?? '', t.status === 'cumple' ? 'Conforme' : t.status === 'no_cumple' ? 'No conforme' : '']),
    ),
  ];

  if (sinCategoria.length) {
    out.push(h2('6.6 Otros ensayos registrados'));
    out.push(dataTable(
      [{ label: 'Ensayo', w: 3526 }, { label: 'Valor', w: 2500 }, { label: 'Estado', w: 3000 }],
      sinCategoria.map(t => [t.label, `${val(t.value, '')} ${t.unit ?? ''}`.trim(), t.status.replace('_', ' ')]),
    ));
  }

  return out;
}

async function loadImage(url: string): Promise<{ data: Uint8Array; dataUrl: string; type: 'png' | 'jpg' } | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return {
      data: new Uint8Array(await blob.arrayBuffer()),
      dataUrl,
      type: blob.type.includes('png') ? 'png' : 'jpg',
    };
  } catch {
    return null;
  }
}

async function buildRegistroFotografico(report: Report): Promise<(Paragraph | Table)[]> {
  const out: (Paragraph | Table)[] = [
    h1('7. REGISTRO FOTOGRÁFICO'),
    new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: 'Cada imagen debe ir acompañada de su descripción, fecha y ubicación.' })] }),
  ];
  const photos = report.photos.slice().sort((a, b) => a.order - b.order);
  const half = CONTENT_W / 2;

  if (!photos.length) {
    out.push(new Paragraph({ children: [placeholder('No se registraron fotografías.')] }));
    return out;
  }

  for (let index = 0; index < photos.length; index += 2) {
    const pair = photos.slice(index, index + 2);
    const cells: TableCell[] = [];
    for (const [offset, photo] of pair.entries()) {
      const image = await loadImage(photo.url);
      cells.push(new TableCell({
        width: { size: half, type: WidthType.DXA },
        children: [
          ...(image
            ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: image.data, transformation: { width: 245, height: 165 }, type: image.type })] })]
            : [new Paragraph({ alignment: AlignmentType.CENTER, children: [placeholder('(Imagen)')] })]),
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Foto N° ${index + offset + 1} – ${photo.caption || '[Descripción]'}`, size: 18 })] }),
        ],
      }));
    }
    while (cells.length < 2) cells.push(new TableCell({ width: { size: half, type: WidthType.DXA }, children: [new Paragraph('')] }));
    out.push(new Table({ width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: [half, half], borders: allBorders, rows: [new TableRow({ children: cells })] }));
  }
  return out;
}

function buildCierre(report: Report, creator: ExportCreator): (Paragraph | Table)[] {
  const r = report as ReportExt;
  const half = CONTENT_W / 2;
  return [
    h1('8. CONCLUSIONES'),
    new Paragraph({ children: [r.conclusions ? new TextRun({ text: r.conclusions }) : placeholder('[Resumen del estado de la instalación una vez ejecutados los trabajos y resultado global de los ensayos.]')] }),
    h2('8.1 Trabajos pendientes / recomendaciones'),
    ...(r.recommendations?.length
      ? r.recommendations.map(t => bullet(t))
      : report.worksPending.length
        ? report.worksPending.map(item => bullet(item.text))
        : [bullet('[Recomendación]', true)]),
    h1('9. DECLARACIÓN DE RESPONSABILIDAD'),
    new Paragraph({ children: [new TextRun({
      text: 'Se deja constancia de que las observaciones y trabajos señalados en el presente informe corresponden al estado verificado de la instalación a la fecha de inspección. La ejecución o postergación de las mejoras indicadas, así como el uso posterior de la instalación, son de responsabilidad del propietario o mandante, conforme a la normativa vigente de la Superintendencia de Electricidad y Combustibles (SEC).',
    })] }),
    h1('10. FIRMAS'),
    spacer(), spacer(), spacer(),
    new Table({
      width: { size: CONTENT_W, type: WidthType.DXA },
      columnWidths: [half, half],
      borders: allBorders,
      rows: [new TableRow({
        children: [
          cell([
            spacer(),
            cellPara([new TextRun({ text: '_______________________________' })], { align: AlignmentType.CENTER }),
            cellPara([new TextRun({ text: creator.name || '[Nombre del instalador]', bold: true })], { align: AlignmentType.CENTER }),
            cellPara([new TextRun({ text: `Instalador Eléctrico Clase ${creator.licenseClass || '[ ]'} – N° SEC ${creator.rut || '[ ]'}`, size: 18 })], { align: AlignmentType.CENTER }),
          ], { width: half }),
          cell([
            spacer(),
            cellPara([new TextRun({ text: '_______________________________' })], { align: AlignmentType.CENTER }),
            cellPara([new TextRun({ text: r.reviewerName || '[Nombre del revisor / mandante]', bold: true })], { align: AlignmentType.CENTER }),
            cellPara([new TextRun({ text: r.reviewerRole || '[Cargo]', size: 18 })], { align: AlignmentType.CENTER }),
          ], { width: half }),
        ],
      })],
    }),
    new Paragraph({ children: [new PageBreak()] }),
    h1('ANEXOS'),
    bullet('Anexo A: Certificados de calibración de instrumentos.'),
    bullet('Anexo B: Certificados de materiales y protecciones (SEC).'),
    bullet('Anexo C: Planos y esquema unilineal en tamaño original.'),
    bullet('Anexo D: Declaración de instalación eléctrica (TE-1 / TE-2), cuando corresponda.'),
    bullet('Anexo E: Registro fotográfico ampliado.'),
  ];
}

function buildHeaderFooter(report: Report): { header: Header; footer: Footer } {
  const r = report as ReportExt;
  return {
    header: new Header({
      children: [new Paragraph({
        alignment: AlignmentType.RIGHT,
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: GRIS, space: 4 } },
        children: [new TextRun({ text: `Informe técnico de verificación eléctrica – ${reportTitle(report)} – Rev. ${r.revisionNumber ?? '00'}`, color: GRIS, size: 18 })],
      })],
    }),
    footer: new Footer({
      children: [new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: 'Página ', color: GRIS, size: 18 }),
          new TextRun({ children: [PageNumber.CURRENT], color: GRIS, size: 18 }),
          new TextRun({ text: ' de ', color: GRIS, size: 18 }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], color: GRIS, size: 18 }),
        ],
      })],
    }),
  };
}

// ---------------------------------------------------------------------------
// Export DOCX
// ---------------------------------------------------------------------------

async function exportDocx(report: Report, creator: ExportCreator, options: ExportOptions): Promise<void> {
  const children: (Paragraph | Table)[] = [
    ...(await buildCover(report, creator)),
    ...(options.includeIndex ? buildIndex(report, creator) : []),
    ...buildGeneralidades(report, creator),
    ...buildInstrumentos(report),
    ...(await buildInspeccion(report)),
    ...buildTrabajos(report),
  ];

  if (report.type !== 'imagenes') {
    children.push(...(await buildMemoriaCalculo(report)));
  }
  if (report.type === 'verificacion') {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(...buildEnsayos(report));
  }

  children.push(new Paragraph({ children: [new PageBreak()] }));
  children.push(...(await buildRegistroFotografico(report)));
  children.push(...buildCierre(report, creator));

  const { header, footer } = buildHeaderFooter(report);

  const document = new Document({
    styles: {
      default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { line: 276, after: 120 } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { bold: true, color: AZUL, size: 28 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { bold: true, color: AZUL, size: 24 } },
      ],
    },
    numbering: bulletsConfig(),
    features: { updateFields: true },
    sections: [{
      properties: {
        page: {
          size: { width: A4_WIDTH_TWIP, height: A4_HEIGHT_TWIP },
          margin: { top: 1200, right: 1418, bottom: 1200, left: 1418 },
        },
      },
      headers: { default: header },
      footers: { default: footer },
      children,
    }],
  });

  const blob = await Packer.toBlob(document);
  saveAs(blob, `${cleanFilename(options.filename)}.docx`);
}

// ---------------------------------------------------------------------------
// Export PDF (misma estructura de secciones, con jsPDF)
// ---------------------------------------------------------------------------

function addPdfText(pdf: jsPDF, text: string, y: number, opts: { italic?: boolean; gray?: boolean; size?: number; align?: 'left' | 'center'; color?: [number, number, number] } = {}): number {
  const pageWidth = pdf.internal.pageSize.getWidth();
  pdf.setFont('helvetica', opts.italic ? 'italic' : 'normal');
  pdf.setFontSize(opts.size ?? 10);
  const color = opts.color ?? (opts.gray ? [130, 130, 130] : [0, 0, 0]);
  pdf.setTextColor(color[0], color[1], color[2]);
  const lines = pdf.splitTextToSize(text, pageWidth - 28) as string[];
  for (const line of lines) {
    if (y > 278) { pdf.addPage(); y = 18; }
    const x = opts.align === 'center' ? pageWidth / 2 : 14;
    pdf.text(line, x, y, { align: opts.align === 'center' ? 'center' : 'left' });
    y += 6;
  }
  pdf.setTextColor(0, 0, 0);
  return y;
}

function pdfHeading(pdf: jsPDF, text: string, y: number, level: 1 | 2 = 1): number {
  if (y > 260) { pdf.addPage(); y = 18; }
  pdf.setTextColor(31, 78, 121);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(level === 1 ? 13 : 11);
  y = addPdfText(pdf, text, y, { size: level === 1 ? 13 : 11, color: [31, 78, 121] });
  if (level === 1) {
    pdf.setDrawColor(31, 78, 121);
    pdf.line(14, y, 196, y);
  }
  pdf.setTextColor(0, 0, 0);
  return y + 5;
}

function pdfTable(pdf: jsPDF, headers: string[], rows: string[][], y: number, emptyMessage = 'No se registraron datos.'): number {
  const width = 182 / headers.length;
  const rowHeight = (items: string[]) => {
    pdf.setFontSize(7);
    return Math.max(9, ...items.map(item => (pdf.splitTextToSize(item || '', width - 3) as string[]).length * 3.8 + 4));
  };
  const draw = (items: string[], header: boolean) => {
    let x = 14;
    const height = rowHeight(items);
    pdf.setFont('helvetica', header ? 'bold' : 'normal');
    pdf.setFontSize(7);
    items.forEach((item) => {
      pdf.setFillColor(header ? 233 : 255, header ? 238 : 255, header ? 244 : 255);
      pdf.rect(x, y, width, height, header ? 'FD' : 'S');
      pdf.text(pdf.splitTextToSize(item || '', width - 3) as string[], x + 1.5, y + 4.5);
      x += width;
    });
    y += height;
  };
  draw(headers, true);
  if (!rows.length) {
    y = addPdfText(pdf, emptyMessage, y + 2, { italic: true, gray: true });
    return y + 2;
  }
  rows.forEach((row) => {
    if (y + rowHeight(row) > 282) { pdf.addPage(); y = 18; draw(headers, true); }
    draw(row, false);
  });
  return y + 4;
}

function pdfIndex(pdf: jsPDF, report: Report, y: number): number {
  const entries = [
    '1. GENERALIDADES',
    '2. INSTRUMENTOS UTILIZADOS',
    '3. INSPECCIÓN INICIAL',
    '4. TRABAJOS EJECUTADOS',
    ...(report.type !== 'imagenes' ? ['5. MEMORIA DE CÁLCULO Y ESQUEMA UNILINEAL'] : []),
    ...(report.type === 'verificacion' ? ['6. PRUEBAS Y ENSAYOS'] : []),
    '7. REGISTRO FOTOGRÁFICO',
    '8. CONCLUSIONES',
    '9. DECLARACIÓN DE RESPONSABILIDAD',
    '10. FIRMAS',
    'ANEXOS',
  ];
  return entries.reduce((currentY, entry, index) => addPdfText(pdf, `${entry} ........................................................ ${index + 4}`, currentY), y);
}

async function exportPdf(report: Report, creator: ExportCreator, options: ExportOptions): Promise<void> {
  const r = report as ReportExt;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  let y = 34;
  const blue: [number, number, number] = [31, 78, 121];
  y = addPdfText(pdf, reportTypeLabel(report.type), y, { size: 16, align: 'center', color: blue });
  y = addPdfText(pdf, 'INSTALACIÓN ELÉCTRICA', y + 2, { size: 13, align: 'center', color: blue });
  y = addPdfText(pdf, reportTitle(report).toUpperCase(), y + 14, { size: 12, align: 'center' });
  y = addPdfText(pdf, `${ubicacion(report) || '[Dirección – Comuna – Región]'}`, y + 4, { align: 'center' });
  y = addPdfText(pdf, `Coordenadas geográficas: ${coordenadasGeograficas(report) || '[Latitud ; Longitud]'}`, y, { align: 'center' });
  y = addPdfText(pdf, (report.installationType || '[Tipo de instalación]').toUpperCase(), y + 8, { align: 'center', italic: true });
  if (report.coverPhotoUrl) {
    const coverImage = await loadImage(report.coverPhotoUrl);
    if (coverImage) {
      if (y > 145) { pdf.addPage(); y = 20; }
      pdf.addImage(coverImage.dataUrl, coverImage.type === 'png' ? 'PNG' : 'JPEG', 25, y + 4, 160, 90, undefined, 'FAST');
      y += 98;
    }
  } else {
    y = addPdfText(pdf, '[Fotografía de fachada principal]', y + 8, { italic: true, gray: true, align: 'center' });
  }
  y += 12;
  y = pdfTable(pdf, ['Fecha', 'Revisión', 'Preparado por', 'Revisado / V°B°'], [[
    val(report.date, '[DD.MM.AAAA]'),
    `Rev. ${r.revisionNumber ?? '00'}`,
    val(creator.name, '[Nombre]'),
    r.reviewerName || '[Nombre]',
  ]], y);
  y = addPdfText(pdf, `Instalador Eléctrico Clase ${creator.licenseClass || '[ ]'} / N° SEC: ${creator.rut || '[ ]'}`, y + 2, { align: 'center', italic: true });

  pdf.addPage();
  y = 18;

  if (options.includeIndex) {
    y = pdfHeading(pdf, 'CONTROL DE REVISIONES', y);
    y = pdfTable(pdf, ['Rev.', 'Fecha', 'Descripción del cambio', 'Elaboró', 'Revisó'], [['00', report.date || '', 'Emisión inicial del informe', creator.name || '', '']], y);
    y = pdfHeading(pdf, 'ÍNDICE', y + 4);
    y = pdfIndex(pdf, report, y);
    pdf.addPage();
    y = 18;
  }

  y = pdfHeading(pdf, '1. GENERALIDADES', y + 6);
  y = pdfHeading(pdf, '1.1 Objetivo del informe', y, 2);
  y = addPdfText(pdf, r.objective || '[Indicar el propósito del informe]', y, { italic: !r.objective, gray: !r.objective });
  y = pdfHeading(pdf, '1.2 Alcance', y + 4, 2);
  y = addPdfText(pdf, r.scope || '[Describir qué recintos, tableros y circuitos quedan comprendidos en la verificación.]', y, { italic: !r.scope, gray: !r.scope });
  y = pdfHeading(pdf, '1.3 Antecedentes del cliente y de la instalación', y + 4, 2);
  y = addPdfText(pdf, `Propietario / mandante: ${val(report.client)}`, y);
  y = addPdfText(pdf, `RUT: ${val(report.clientRut)}`, y);
  y = addPdfText(pdf, `Dirección: ${ubicacion(report) || NA}`, y);
  y = addPdfText(pdf, `N° de empalme / cliente distribuidora: ${val(r.meterNumber)}`, y);
  y = addPdfText(pdf, `Empresa distribuidora: ${val(r.distributorCompany)}`, y);
  y = addPdfText(pdf, `Tipo de empalme: ${val(r.supplyType)}`, y);
  y = addPdfText(pdf, `Nivel de tensión: ${val(r.voltageLevel, 'Baja tensión')}`, y);
  y = addPdfText(pdf, `Potencia instalada estimada: ${val(r.installedPowerKw)}`, y);
  y = addPdfText(pdf, `Fecha de inspección: ${val(report.date)}`, y);
  y = pdfHeading(pdf, '1.4 Normas y estándares aplicables', y + 4, 2);
  y = addPdfText(pdf, '• Ley 20.808 y normativa vigente de la Superintendencia de Electricidad y Combustibles (SEC).', y);
  y = addPdfText(pdf, `Normas aplicables: ${report.norms.join(', ') || NA}`, y);

  y = pdfHeading(pdf, '2. INSTRUMENTOS UTILIZADOS', y + 6);
  y = pdfTable(pdf, ['Instrumento', 'Marca/Modelo', 'N° serie', 'Calibración'],
    report.instruments.filter(i => i.selected).map((i) => {
      const ie = i as InstrumentExt;
      return [i.name, i.model ?? '', ie.serialNumber ?? '', i.calibrationDate ?? ''];
    }), y, 'No se registraron instrumentos.');

  y = pdfHeading(pdf, '3. INSPECCIÓN INICIAL — Observaciones', y + 6);
  y = pdfHeading(pdf, '3.1 Descripción del inmueble y de la instalación existente', y, 2);
  y = addPdfText(pdf, r.buildingDescription || '[Número de pisos, distribución de recintos, ubicación del empalme y tableros.]', y, { italic: !r.buildingDescription, gray: !r.buildingDescription });
  y = pdfHeading(pdf, '3.2 Planta o imagen de emplazamiento', y + 4, 2);
  const plantImage = report.plantPhotoUrl ? await loadImage(report.plantPhotoUrl) : null;
  if (plantImage) {
    if (y > 210) { pdf.addPage(); y = 18; }
    pdf.addImage(plantImage.dataUrl, plantImage.type === 'png' ? 'PNG' : 'JPEG', 65, y, 80, 52, undefined, 'FAST');
    y += 58;
  } else {
    y = addPdfText(pdf, '[No se cargó una planta o imagen de emplazamiento.]', y, { italic: true, gray: true });
  }
  y = pdfHeading(pdf, '3.3 Observaciones de la inspección inicial', y + 4, 2);
  y = pdfTable(pdf, ['N°', 'Observación', 'Norma', 'Criticidad'],
    (report.observations as ReportItemExt[]).map((o, i) => [String(i + 1), o.text, o.norm ?? '', o.severity ?? '']),
    y, 'No se registraron observaciones.');

  y = pdfHeading(pdf, '4. TRABAJOS EJECUTADOS', y + 6);
  y = pdfTable(pdf, ['N°', 'Descripción del trabajo', 'Obs. que levanta', 'Estado'], [
    ...itemsToRows(report.worksRealized, 'Ejecutado'),
    ...itemsToRows(report.worksPending, 'Pendiente'),
    ...itemsToRows(report.worksTodo, 'Por realizar'),
  ].map((row, index) => [String(index + 1), row[0], '', row[1]]), y, 'No se registraron trabajos.');
  y = pdfHeading(pdf, '4.1 Materiales principales utilizados', y + 4, 2);
  y = addPdfText(pdf, r.materialsPrincipales || '[Indicar marca, sección de conductores, capacidad de protecciones y certificación SEC de cada material.]', y, { italic: !r.materialsPrincipales, gray: !r.materialsPrincipales });

  if (report.type !== 'imagenes') {
    y = pdfHeading(pdf, '5. MEMORIA DE CÁLCULO Y ESQUEMA UNILINEAL', y + 6);
    y = pdfHeading(pdf, '5.1 Cálculo justificativo', y, 2);
    const circuits = r.loadCircuits ?? [];
    y = pdfTable(pdf, ['Circuito', 'Potencia (W)', 'Corriente (A)', 'Conductor (mm²)', 'Protección', 'ΔV (%)'], circuits.map(c => [c.name, val(c.powerW, ''), val(c.currentA, ''), c.conductorMm2 ?? '', c.protection ?? '', val(c.voltageDropPct, '')]), y, 'No se registró memoria de cálculo.');
    y = pdfHeading(pdf, '5.2 Esquema unilineal', y + 4, 2);
    const schemaImage = report.schemaUrl ? await loadImage(report.schemaUrl) : null;
    if (schemaImage) {
      if (y > 210) { pdf.addPage(); y = 18; }
      pdf.addImage(schemaImage.dataUrl, schemaImage.type === 'png' ? 'PNG' : 'JPEG', 65, y, 80, 52, undefined, 'FAST');
      y += 58;
    } else {
      y = addPdfText(pdf, '[No se cargó un esquema unilineal.]', y, { italic: true, gray: true });
    }
    y = pdfHeading(pdf, '5.3 Cálculos adjuntos', y + 4, 2);
    const calcImage = report.calcUrl ? await loadImage(report.calcUrl) : null;
    if (calcImage) {
      if (y > 210) { pdf.addPage(); y = 18; }
      pdf.addImage(calcImage.dataUrl, calcImage.type === 'png' ? 'PNG' : 'JPEG', 65, y, 80, 52, undefined, 'FAST');
      y += 58;
    } else {
      y = addPdfText(pdf, '[No se cargó una imagen de cálculos.]', y, { italic: true, gray: true });
    }
  }

  if (report.type === 'verificacion') {
    pdf.addPage();
    y = 18;
    y = pdfHeading(pdf, '6. PRUEBAS Y ENSAYOS', y + 6);
    const tests = report.tests as TestExt[];
    const categories: Array<[string, TestExt['category'], string[]]> = [
      ['6.1 Continuidad de conductores', 'continuidad', ['Circuito ensayado', 'Valor medido (Ω)', 'Criterio', 'Resultado']],
      ['6.2 Resistencia de aislación', 'aislacion', ['Circuito / tablero', 'Tensión de ensayo (V)', 'Valor medido (MΩ)', 'Resultado']],
      ['6.4 Protecciones diferenciales', 'diferencial', ['Tablero / circuito', 'IΔn (mA)', 'Tiempo de disparo (ms)', 'Resultado']],
      ['6.5 Medición de niveles de iluminación (luxometría)', 'luxometria', ['Recinto', 'Lux medidos', 'Lux exigidos', 'Resultado']],
    ];
    for (const [title, category, headers] of categories) {
      y = pdfHeading(pdf, title, y + 4, 2);
      y = pdfTable(pdf, headers, testsByCategory(tests, category).map(t => [t.label, val(t.value, ''), t.criterion ?? t.unit ?? '', t.status === 'cumple' ? 'Conforme' : t.status === 'no_cumple' ? 'No conforme' : '']), y);
    }
    y = pdfHeading(pdf, '6.3 Resistencia de puesta a tierra', y + 4, 2);
    y = addPdfText(pdf, `Valor medido: ${val(r.groundingResistanceOhm, '[__] Ω')}`, y);
    y = addPdfText(pdf, `Instrumento: ${val(r.groundingInstrument, '[Marca / modelo]')}`, y);
    y = addPdfText(pdf, `Método: ${val(r.groundingMethod, 'Caída de potencial, configuración de tres electrodos')}`, y);
  }

  const photos = report.photos.slice().sort((a, b) => a.order - b.order);
  {
    pdf.addPage();
    y = 18;
    y = pdfHeading(pdf, '7. REGISTRO FOTOGRÁFICO', y);
    if (!photos.length) {
      y = addPdfText(pdf, '[No se registraron fotografías.]', y, { italic: true, gray: true });
    }
    for (let index = 0; index < photos.length; index += 2) {
      const pair = photos.slice(index, index + 2);
      if (y > 210) { pdf.addPage(); y = 18; }
      for (const [offset, photo] of pair.entries()) {
        const image = await loadImage(photo.url);
        const x = offset === 0 ? 16 : 108;
        if (image) pdf.addImage(image.dataUrl, image.type === 'png' ? 'PNG' : 'JPEG', x, y, 82, 58, undefined, 'FAST');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.text(pdf.splitTextToSize(`${index + offset + 1}. ${(photo.caption || 'Registro fotográfico').toUpperCase()}`, 82) as string[], x, y + 63);
      }
      y += 76;
    }
  }

  y = pdfHeading(pdf, '8. CONCLUSIONES', y + 8);
  y = addPdfText(pdf, r.conclusions || (report.worksPending.length ? report.worksPending.map(i => i.text).join(' ') : '[Resumen del estado de la instalación y recomendaciones.]'), y);
  y = pdfHeading(pdf, '8.1 Trabajos pendientes / recomendaciones', y + 4, 2);
  const recommendations = r.recommendations?.length ? r.recommendations : report.worksPending.map(item => item.text);
  y = addPdfText(pdf, recommendations.length ? recommendations.map(item => `• ${item}`).join('\n') : '• [Recomendación]', y);
  y = pdfHeading(pdf, '9. DECLARACIÓN DE RESPONSABILIDAD', y + 8);
  y = addPdfText(pdf, 'Se deja constancia de que las observaciones y trabajos señalados corresponden al estado verificado de la instalación a la fecha de inspección, conforme a la normativa vigente de la SEC.', y);
  y = pdfHeading(pdf, '10. FIRMAS', y + 8);
  pdfTable(pdf, ['Instalador responsable', 'Revisor / mandante'], [[
    `${creator.name || '[Nombre]'} - Clase ${creator.licenseClass || '[ ]'}`,
    r.reviewerName || '[Nombre y cargo]',
  ]], y);

  pdf.addPage();
  y = pdfHeading(pdf, 'ANEXOS', 22);
  y = addPdfText(pdf, '• Anexo A: Certificados de calibración de instrumentos.', y);
  y = addPdfText(pdf, '• Anexo B: Certificados de materiales y protecciones (SEC).', y);
  y = addPdfText(pdf, '• Anexo C: Planos y esquema unilineal en tamaño original.', y);
  y = addPdfText(pdf, '• Anexo D: Declaración de instalación eléctrica (TE-1 / TE-2), cuando corresponda.', y);
  addPdfText(pdf, '• Anexo E: Registro fotográfico ampliado.', y);

  for (let page = 1; page <= pdf.getNumberOfPages(); page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(191, 191, 191);
    pdf.line(14, 12, 196, 12);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(128, 128, 128);
    pdf.text(`Informe técnico de verificación eléctrica - ${reportTitle(report)} - Rev. ${r.revisionNumber ?? '00'}`, 196, 9, { align: 'right' });
    pdf.line(14, 286, 196, 286);
    pdf.text(`Página ${page} de ${pdf.getNumberOfPages()}`, 105, 291, { align: 'center' });
  }

  pdf.save(`${cleanFilename(options.filename)}.pdf`);
}

// ---------------------------------------------------------------------------
// API pública (sin cambios de firma)
// ---------------------------------------------------------------------------

export async function exportReport(
  report: Report,
  creator: ExportCreator,
  format: 'pdf' | 'docx',
  options: ExportOptions,
): Promise<void> {
  if (format === 'docx') {
    await exportDocx(report, creator, options);
  } else {
    await exportPdf(report, creator, options);
  }
}