import './regeneratorShim'; // debe ir antes de 'exceljs' (evita el error de CSP 'unsafe-eval')
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { jsPDF } from 'jspdf';
import { QuoteCategory, QuoteData, QuoteLine } from '../types';
import { amountInWords, clp, computeQuote, lineTotal, num, QUOTE_CATEGORIES, SCENARIOS } from './quotes';
import { addChartsToXlsx, CATEGORICAL, ChartSpec } from './xlsxCharts';
import { Issuer, fitInside, loadImage } from './company';
import { makePdfUnicodeSafe } from './pdfText';

const NAVY = 'FF0C2D4E';
const NAVY_LIGHT = 'FF1A4A7A';
const ACCENT = 'FFF59E0B';
const SURFACE = 'FFEEF4FB';
const INPUT_BLUE = 'FF1D4ED8';
const MONEY = '"$"#,##0';
const PCT = '0.0%';

const solid = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin' as const, color: { argb: 'FFCBD5E1' } };
const boxed: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin };

const categoryColor = (category: QuoteCategory) => CATEGORICAL[QUOTE_CATEGORIES.indexOf(category) % CATEGORICAL.length];

export function quoteFilename(data: QuoteData): string {
  const slug = (data.title || 'cotizacion').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 50);
  return `cotizacion_${data.number || 's-n'}_${slug}`;
}

/** Numeración por sección: 1.1, 1.2, 2.1… en el orden en que aparecen las secciones. */
export function numberLines(lines: QuoteLine[]): { line: QuoteLine; item: string; sectionIndex: number }[] {
  const sections: string[] = [];
  const counters = new Map<string, number>();
  return lines.map(line => {
    const key = line.section.trim() || 'General';
    if (!sections.includes(key)) sections.push(key);
    const sectionIndex = sections.indexOf(key) + 1;
    const n = (counters.get(key) ?? 0) + 1;
    counters.set(key, n);
    return { line, item: `${sectionIndex}.${n}`, sectionIndex };
  });
}

function sortedBySection(lines: QuoteLine[]): QuoteLine[] {
  const order: string[] = [];
  lines.forEach(l => { const k = l.section.trim() || 'General'; if (!order.includes(k)) order.push(k); });
  return [...lines].sort((a, b) => order.indexOf(a.section.trim() || 'General') - order.indexOf(b.section.trim() || 'General'));
}

// ─── Excel ──────────────────────────────────────────────────────────────────

export async function buildQuoteWorkbook(data: QuoteData, issuer: Issuer): Promise<Blob> {
  const totals = computeQuote(data);
  const lines = sortedBySection(data.lines.filter(l => l.description.trim() || lineTotal(l) > 0));
  const numbered = numberLines(lines);
  const wb = new ExcelJS.Workbook();
  wb.creator = issuer.companyName;
  // company/title no están en los tipos de exceljs 3, pero se escriben en las propiedades del archivo.
  Object.assign(wb, { company: issuer.companyName, title: `Cotización N° ${data.number}` });
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  // Orden de pestañas: lo que mira el cliente primero.
  const resumen = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }], properties: { tabColor: { argb: NAVY } } });
  const detalle = wb.addWorksheet('Detalle', { views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }], properties: { tabColor: { argb: ACCENT } } });
  const analisis = wb.addWorksheet('Análisis', { views: [{ showGridLines: false }], properties: { tabColor: { argb: 'FF2A78D6' } } });
  const condiciones = wb.addWorksheet('Condiciones', { views: [{ showGridLines: false }] });
  const params = wb.addWorksheet('Parámetros', { views: [{ showGridLines: false }] });

  // ── Parámetros (celdas editables en azul) ──
  params.columns = [{ width: 30 }, { width: 14 }, { width: 52 }];
  titleRow(params, 'PARÁMETROS Y SUPUESTOS ECONÓMICOS', 3);
  headerRow(params, 3, ['Parámetro', 'Valor', 'Observación']);
  const paramRows: [string, number, string, string][] = [
    ['IVA', data.params.ivaPct / 100, 'Tasa tributaria vigente', PCT],
    ['Gastos generales', data.params.generalExpensesPct / 100, 'Administración, logística y supervisión (sobre costo directo)', PCT],
    ['Contingencia', data.params.contingencyPct / 100, 'Riesgos e incertidumbre de cantidades/precios', PCT],
    ['Utilidad', data.params.profitPct / 100, 'Margen sobre costo directo', PCT],
    ...SCENARIOS.map(s => [`Factor ${s.name}`, s.factor, s.description, '0.00'] as [string, number, string, string]),
  ];
  paramRows.forEach(([label, value, note, fmt], i) => {
    const row = params.getRow(4 + i);
    row.values = [label, value, note];
    row.getCell(2).numFmt = fmt;
    row.getCell(2).font = { color: { argb: INPUT_BLUE }, bold: true };
    row.getCell(2).fill = solid('FFFFFBEB');
    row.eachCell(c => { c.border = boxed; });
  });
  params.getCell('A12').value = 'Las celdas en azul son editables: al cambiarlas se recalculan el detalle, el resumen y los gráficos.';
  params.getCell('A12').font = { italic: true, color: { argb: 'FF64748B' }, size: 9 };
  const P = { iva: "'Parámetros'!$B$4", gg: "'Parámetros'!$B$5", cont: "'Parámetros'!$B$6", util: "'Parámetros'!$B$7" };
  const pct = { iva: data.params.ivaPct / 100, gg: data.params.generalExpensesPct / 100, cont: data.params.contingencyPct / 100, util: data.params.profitPct / 100 };

  // ── Detalle (cuadro de precios con fórmulas) ──
  detalle.columns = [
    { width: 7 }, { width: 26 }, { width: 14 }, { width: 46 }, { width: 8 }, { width: 10 }, { width: 14 },
    { width: 15 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 15 }, { width: 16 }, { width: 9 },
  ];
  titleRow(detalle, `CUADRO DE PRECIOS — COTIZACIÓN N° ${data.number}`, 14);
  detalle.mergeCells(2, 1, 2, 14);
  detalle.getCell('A2').value = `${data.title} · Cliente: ${data.client.name || 'Sin especificar'} · Fecha: ${formatDate(data.date)}`;
  detalle.getCell('A2').font = { italic: true, color: { argb: 'FF475569' } };
  headerRow(detalle, 4, ['Ítem', 'Sección', 'Categoría', 'Descripción', 'Unidad', 'Cantidad', 'P. unitario', 'Subtotal', 'Gastos gen.', 'Contingencia', 'Utilidad', 'Neto', 'Total c/IVA', 'Plazo (d)']);
  const first = 5;
  const last = first + Math.max(numbered.length, 1) - 1;
  numbered.forEach(({ line, item, sectionIndex }, i) => {
    const r = first + i;
    const qty = num(line.quantity);
    const price = num(line.unitPrice);
    const sub = qty * price;
    const row = detalle.getRow(r);
    row.values = [item, line.section, line.category, line.description, line.unit, qty, price];
    row.getCell(8).value = { date1904: false, formula: `F${r}*G${r}`, result: sub };
    row.getCell(9).value = { date1904: false, formula: `H${r}*${P.gg}`, result: sub * pct.gg };
    row.getCell(10).value = { date1904: false, formula: `H${r}*${P.cont}`, result: sub * pct.cont };
    row.getCell(11).value = { date1904: false, formula: `H${r}*${P.util}`, result: sub * pct.util };
    const net = sub * (1 + pct.gg + pct.cont + pct.util);
    row.getCell(12).value = { date1904: false, formula: `SUM(H${r}:K${r})`, result: net };
    row.getCell(13).value = { date1904: false, formula: `L${r}*(1+${P.iva})`, result: net * (1 + pct.iva) };
    row.getCell(14).value = num(line.days) || null;
    [6, 7].forEach(c => { row.getCell(c).font = { color: { argb: INPUT_BLUE } }; });
    [7, 8, 9, 10, 11, 12, 13].forEach(c => { row.getCell(c).numFmt = MONEY; });
    row.getCell(6).numFmt = '#,##0.##';
    row.getCell(4).alignment = { wrapText: true, vertical: 'top' };
    row.eachCell({ includeEmpty: true }, c => { c.border = boxed; if (sectionIndex % 2 === 0) c.fill = solid('FFF8FAFC'); });
  });
  const totalRow = last + 1;
  const tr = detalle.getRow(totalRow);
  tr.getCell(1).value = 'TOTALES';
  detalle.mergeCells(totalRow, 1, totalRow, 7);
  const sumResults: Record<number, number> = { 8: totals.direct, 9: totals.generalExpenses, 10: totals.contingency, 11: totals.profit, 12: totals.net, 13: totals.total };
  [8, 9, 10, 11, 12, 13].forEach(c => {
    const col = String.fromCharCode(64 + c);
    tr.getCell(c).value = { date1904: false, formula: `SUM(${col}${first}:${col}${last})`, result: sumResults[c] };
    tr.getCell(c).numFmt = MONEY;
  });
  tr.eachCell({ includeEmpty: true }, c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = solid(NAVY); c.border = boxed; });
  detalle.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: 14 } };
  detalle.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, printTitlesRow: '4:4' };
  const D = (col: string) => `'Detalle'!$${col}$${first}:$${col}$${last}`;
  const directRef = `'Detalle'!$H$${totalRow}`;

  // ── Análisis (tablas que alimentan los gráficos) ──
  analisis.columns = [{ width: 44 }, { width: 16 }, { width: 11 }, { width: 3 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 13 }];
  titleRow(analisis, 'ANÁLISIS DE COSTOS', 3);

  const categories = totals.byCategory.length ? totals.byCategory : [{ category: QUOTE_CATEGORIES[0], total: 0, share: 0 }];
  headerRow(analisis, 3, ['Costo directo por categoría', 'Monto', '%']);
  const catStart = 4;
  categories.forEach((c, i) => {
    const r = catStart + i;
    const row = analisis.getRow(r);
    row.getCell(1).value = c.category;
    row.getCell(2).value = { date1904: false, formula: `SUMIF(${D('C')},A${r},${D('H')})`, result: c.total };
    row.getCell(3).value = { date1904: false, formula: `IFERROR(B${r}/${directRef},0)`, result: c.share };
    row.getCell(2).numFmt = MONEY;
    row.getCell(3).numFmt = PCT;
    row.eachCell(cell => { cell.border = boxed; });
    row.getCell(1).fill = solid(`FF${categoryColor(c.category)}`);
    row.getCell(1).font = { color: { argb: 'FFFFFFFF' }, bold: true };
  });
  const catEnd = catStart + categories.length - 1;

  const priceStart = catEnd + 3;
  headerRow(analisis, priceStart - 1, ['Formación del precio', 'Monto', '% del total']);
  const priceRows: [string, string, number][] = [
    ['Costo directo', `${directRef}`, totals.direct],
    ['Gastos generales', `'Detalle'!$I$${totalRow}`, totals.generalExpenses],
    ['Contingencia', `'Detalle'!$J$${totalRow}`, totals.contingency],
    ['Utilidad', `'Detalle'!$K$${totalRow}`, totals.profit],
    ['IVA', `'Detalle'!$L$${totalRow}*${P.iva}`, totals.iva],
  ];
  priceRows.forEach(([label, formula, result], i) => {
    const r = priceStart + i;
    const row = analisis.getRow(r);
    row.getCell(1).value = label;
    row.getCell(2).value = { date1904: false, formula, result };
    row.getCell(3).value = { date1904: false, formula: `IFERROR(B${r}/SUM($B$${priceStart}:$B$${priceStart + priceRows.length - 1}),0)`, result: totals.total ? result / totals.total : 0 };
    row.getCell(2).numFmt = MONEY;
    row.getCell(3).numFmt = PCT;
    row.eachCell(cell => { cell.border = boxed; });
  });
  const priceEnd = priceStart + priceRows.length - 1;
  const totalPriceRow = analisis.getRow(priceEnd + 1);
  totalPriceRow.getCell(1).value = 'TOTAL CON IVA';
  totalPriceRow.getCell(2).value = { date1904: false, formula: `SUM(B${priceStart}:B${priceEnd})`, result: totals.total };
  totalPriceRow.getCell(2).numFmt = MONEY;
  totalPriceRow.eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = solid(NAVY); });

  const sections = totals.bySection.length ? totals.bySection : [{ section: 'General', total: 0 }];
  const secStart = priceEnd + 4;
  headerRow(analisis, secStart - 1, ['Costo directo por sección', 'Monto', '%']);
  sections.forEach((s, i) => {
    const r = secStart + i;
    const row = analisis.getRow(r);
    row.getCell(1).value = s.section;
    row.getCell(2).value = { date1904: false, formula: `SUMIF(${D('B')},A${r},${D('H')})`, result: s.total };
    row.getCell(3).value = { date1904: false, formula: `IFERROR(B${r}/${directRef},0)`, result: totals.direct ? s.total / totals.direct : 0 };
    row.getCell(2).numFmt = MONEY;
    row.getCell(3).numFmt = PCT;
    row.eachCell(cell => { cell.border = boxed; });
  });
  const secEnd = secStart + sections.length - 1;

  const ranked = numbered
    .map(({ line }, i) => ({ line, row: first + i, total: lineTotal(line) }))
    .filter(x => x.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);
  const topList = ranked.length ? ranked : [{ line: lines[0] ?? { description: 'Sin partidas' } as QuoteLine, row: first, total: 0 }];
  const topStart = secEnd + 4;
  headerRow(analisis, topStart - 1, ['Partidas de mayor costo (Top 10)', 'Subtotal', '% acum.']);
  let cumulative = 0;
  topList.forEach((x, i) => {
    const r = topStart + i;
    cumulative += x.total;
    const row = analisis.getRow(r);
    row.getCell(1).value = { date1904: false, formula: `LEFT('Detalle'!$A$${x.row}&" "&'Detalle'!$D$${x.row},60)`, result: `${numbered[x.row - first]?.item ?? ''} ${x.line.description}`.slice(0, 60) };
    row.getCell(2).value = { date1904: false, formula: `'Detalle'!$H$${x.row}`, result: x.total };
    row.getCell(3).value = { date1904: false, formula: `IFERROR(SUM($B$${topStart}:B${r})/${directRef},0)`, result: totals.direct ? cumulative / totals.direct : 0 };
    row.getCell(2).numFmt = MONEY;
    row.getCell(3).numFmt = PCT;
    row.eachCell(cell => { cell.border = boxed; });
  });
  const topEnd = topStart + topList.length - 1;

  const scnStart = topEnd + 4;
  headerRow(analisis, scnStart - 1, ['Escenario', 'Neto', 'IVA', '', 'Total']);
  SCENARIOS.forEach((s, i) => {
    const r = scnStart + i;
    const net = totals.net * s.factor;
    const row = analisis.getRow(r);
    row.getCell(1).value = `${s.name} (×${s.factor.toFixed(2).replace('.', ',')})`;
    row.getCell(2).value = { date1904: false, formula: `'Detalle'!$L$${totalRow}*'Parámetros'!$B$${8 + i}`, result: net };
    row.getCell(3).value = { date1904: false, formula: `B${r}*${P.iva}`, result: net * pct.iva };
    row.getCell(5).value = { date1904: false, formula: `B${r}+C${r}`, result: net * (1 + pct.iva) };
    [2, 3, 5].forEach(c => { row.getCell(c).numFmt = MONEY; });
    row.eachCell(cell => { cell.border = boxed; });
  });
  const scnEnd = scnStart + SCENARIOS.length - 1;

  // ── Resumen ──
  resumen.columns = [{ width: 30 }, { width: 20 }, { width: 11 }, { width: 3 }, ...Array.from({ length: 10 }, () => ({ width: 11 }))];
  resumen.mergeCells('A1:N1');
  resumen.getCell('A1').value = `PROPUESTA ECONÓMICA — COTIZACIÓN N° ${data.number}`;
  resumen.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
  resumen.getCell('A1').fill = solid(NAVY);
  resumen.getCell('A1').alignment = { vertical: 'middle', indent: 1 };
  resumen.getRow(1).height = 32;
  resumen.mergeCells('A2:N2');
  resumen.getCell('A2').value = [issuer.companyName, issuer.companyRut && `RUT ${issuer.companyRut}`, issuer.companyAddress, issuer.phone].filter(Boolean).join(' · ');
  resumen.getCell('A2').font = { color: { argb: 'FF475569' }, size: 9 };
  resumen.mergeCells('A3:C3');
  resumen.getCell('A3').value = data.title;
  resumen.getCell('A3').font = { bold: true, size: 12, color: { argb: NAVY } };

  const info: [string, string][] = [
    ['Cotización N°', data.number],
    ...(data.replaces ? [['En reemplazo de', `N° ${data.replaces}`] as [string, string]] : []),
    ['Fecha', formatDate(data.date)],
    ['Cliente', data.client.name || 'Sin especificar'],
    ['RUT cliente', data.client.rut || '—'],
    ['Contacto', [data.client.contact, data.client.email, data.client.phone].filter(Boolean).join(' · ') || '—'],
    ['Dirección de la obra', data.client.address || '—'],
    ['Validez de la oferta', data.commercial.validity || '—'],
    ['Plazo estimado', data.commercial.deliveryTerm || (totals.maxDays ? `${totals.maxDays} días hábiles` : '—')],
  ];
  info.forEach(([label, value], i) => {
    const row = resumen.getRow(5 + i);
    row.getCell(1).value = label;
    row.getCell(2).value = value;
    resumen.mergeCells(5 + i, 2, 5 + i, 3);
    row.getCell(1).font = { bold: true, color: { argb: NAVY_LIGHT } };
    row.getCell(2).alignment = { wrapText: true };
  });
  const sumStart = 6 + info.length;
  headerRow(resumen, sumStart, ['Formación del precio', 'Monto (CLP)', '% total']);
  const summaryRows: [string, string, number, boolean][] = [
    ['Costo directo', directRef, totals.direct, false],
    ['Gastos generales', `'Detalle'!$I$${totalRow}`, totals.generalExpenses, false],
    ['Contingencia', `'Detalle'!$J$${totalRow}`, totals.contingency, false],
    ['Utilidad', `'Detalle'!$K$${totalRow}`, totals.profit, false],
    ['SUBTOTAL NETO', `'Detalle'!$L$${totalRow}`, totals.net, true],
    ['IVA', `'Detalle'!$L$${totalRow}*${P.iva}`, totals.iva, false],
    ['TOTAL PROPUESTA', `'Detalle'!$L$${totalRow}*(1+${P.iva})`, totals.total, true],
  ];
  const totalCell = `$B$${sumStart + summaryRows.length}`;
  summaryRows.forEach(([label, formula, result, strong], i) => {
    const r = sumStart + 1 + i;
    const row = resumen.getRow(r);
    row.getCell(1).value = label;
    row.getCell(2).value = { date1904: false, formula, result };
    row.getCell(3).value = { date1904: false, formula: `IFERROR(B${r}/${totalCell},0)`, result: totals.total ? result / totals.total : 0 };
    row.getCell(2).numFmt = MONEY;
    row.getCell(3).numFmt = PCT;
    row.eachCell(cell => { cell.border = boxed; if (strong) { cell.font = { bold: true }; cell.fill = solid(SURFACE); } });
  });
  const last2 = resumen.getRow(sumStart + summaryRows.length);
  last2.eachCell(cell => { cell.fill = solid(NAVY); cell.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } }; });
  const wordsRow = sumStart + summaryRows.length + 2;
  resumen.mergeCells(wordsRow, 1, wordsRow + 1, 3);
  resumen.getCell(wordsRow, 1).value = `Son: ${amountInWords(totals.total)} (IVA incluido).`;
  resumen.getCell(wordsRow, 1).font = { italic: true, color: { argb: 'FF475569' } };
  resumen.getCell(wordsRow, 1).alignment = { wrapText: true, vertical: 'top' };

  const kpiRow = wordsRow + 3;
  headerRow(resumen, kpiRow, ['Indicadores', 'Valor', '']);
  const kpis: [string, string | number, string?][] = [
    ['N° de partidas', lines.length],
    ['Categoría principal', totals.byCategory.slice().sort((a, b) => b.total - a.total)[0]?.category ?? '—'],
    ['Margen (GG + contingencia + utilidad)', totals.net ? (totals.net - totals.direct) / totals.net : 0, PCT],
    ['Plazo máximo por partida', totals.maxDays ? `${totals.maxDays} días` : '—'],
  ];
  kpis.forEach(([label, value, fmt], i) => {
    const row = resumen.getRow(kpiRow + 1 + i);
    row.getCell(1).value = label;
    row.getCell(2).value = value;
    if (fmt) row.getCell(2).numFmt = fmt;
    row.eachCell(cell => { cell.border = boxed; });
  });
  resumen.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 9 };

  const logo = issuer.logoUrl ? await loadImage(issuer.logoUrl) : null;
  if (logo) {
    const id = wb.addImage({ base64: logo.dataUrl, extension: logo.type === 'png' ? 'png' : 'jpeg' });
    const size = fitInside(logo.width, logo.height, 150, 38);
    resumen.addImage(id, { tl: { col: 12.2, row: 1.05 }, ext: size, editAs: 'oneCell' });
  }

  // ── Condiciones ──
  condiciones.columns = [{ width: 30 }, { width: 90 }];
  titleRow(condiciones, 'CONDICIONES COMERCIALES Y ALCANCE', 2);
  let cr = 3;
  const block = (heading: string, items: string[]) => {
    headerRow(condiciones, cr, [heading, '']);
    condiciones.mergeCells(cr, 1, cr, 2);
    cr += 1;
    (items.length ? items : ['—']).forEach(text => {
      condiciones.mergeCells(cr, 1, cr, 2);
      condiciones.getCell(cr, 1).value = `•  ${text}`;
      condiciones.getCell(cr, 1).alignment = { wrapText: true, vertical: 'top' };
      condiciones.getRow(cr).height = Math.max(16, Math.ceil(text.length / 105) * 15);
      cr += 1;
    });
    cr += 1;
  };
  block('Alcances de la cotización', data.scope.filter(Boolean));
  block('Exclusiones', data.exclusions.filter(Boolean));
  headerRow(condiciones, cr, ['Condiciones comerciales', '']);
  cr += 1;
  ([
    ['Moneda', data.commercial.currency],
    ['Condiciones de pago', data.commercial.paymentTerms],
    ['Validez', data.commercial.validity],
    ['Plazo de entrega', data.commercial.deliveryTerm || (totals.maxDays ? `${totals.maxDays} días hábiles` : '')],
    ['Emisor', [issuer.companyName, issuer.companyRut && `RUT ${issuer.companyRut}`, issuer.giro && `Giro: ${issuer.giro}`].filter(Boolean).join(' · ')],
    ['Dirección / contacto', [issuer.companyAddress, issuer.phone, issuer.email].filter(Boolean).join(' · ')],
    ['Datos para transferencia', data.commercial.bankInfo],
    ...(data.acceptance ? [['Aceptada por', `${data.acceptance.name}${data.acceptance.rut ? ` (RUT ${data.acceptance.rut})` : ''}, firmada el ${new Date(data.acceptance.signedAt).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}`] as [string, string]] : []),
  ] as [string, string][]).forEach(([k, v]) => {
    const row = condiciones.getRow(cr);
    row.values = [k, v || '—'];
    row.getCell(1).font = { bold: true, color: { argb: NAVY_LIGHT } };
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
    row.height = Math.max(16, (v || '').split('\n').length * 15);
    row.eachCell(c => { c.border = boxed; });
    cr += 1;
  });
  if (data.notes) {
    cr += 1;
    condiciones.mergeCells(cr, 1, cr + 2, 2);
    condiciones.getCell(cr, 1).value = data.notes;
    condiciones.getCell(cr, 1).alignment = { wrapText: true, vertical: 'top' };
  }

  const buffer = await wb.xlsx.writeBuffer();

  // ── Gráficos nativos ──
  const A = (col: string, a: number, b: number) => `'Análisis'!$${col}$${a}:$${col}$${b}`;
  const charts: ChartSpec[] = [
    {
      sheet: 'Resumen', kind: 'doughnut', title: 'Distribución del costo directo por categoría',
      categoriesRef: A('A', catStart, catEnd), categories: categories.map(c => c.category),
      series: [{ name: 'Costo directo', ref: A('B', catStart, catEnd), values: categories.map(c => c.total), pointColors: categories.map(c => categoryColor(c.category)) }],
      anchor: { col: 4, row: 3, width: 10, height: 17 },
    },
    {
      sheet: 'Resumen', kind: 'column', title: 'Formación del precio (CLP)',
      categoriesRef: A('A', priceStart, priceEnd), categories: priceRows.map(p => p[0]),
      series: [{ name: 'Monto', ref: A('B', priceStart, priceEnd), values: priceRows.map(p => p[2]) }],
      anchor: { col: 4, row: 21, width: 10, height: 17 },
    },
    {
      sheet: 'Análisis', kind: 'bar', title: 'Partidas de mayor costo',
      categoriesRef: A('A', topStart, topEnd), categories: topList.map(x => `${numbered[x.row - first]?.item ?? ''} ${x.line.description}`.slice(0, 60)),
      series: [{ name: 'Subtotal', ref: A('B', topStart, topEnd), values: topList.map(x => x.total) }],
      anchor: { col: 4, row: 2, width: 8, height: 20 },
    },
    {
      sheet: 'Análisis', kind: 'column', title: 'Costo directo por sección',
      categoriesRef: A('A', secStart, secEnd), categories: sections.map(s => s.section),
      series: [{ name: 'Costo directo', ref: A('B', secStart, secEnd), values: sections.map(s => s.total), color: '1A4A7A' }],
      anchor: { col: 4, row: 23, width: 8, height: 17 },
    },
    {
      sheet: 'Análisis', kind: 'stackedColumn', title: 'Escenarios económicos: neto + IVA',
      categoriesRef: A('A', scnStart, scnEnd), categories: SCENARIOS.map(s => `${s.name} (×${s.factor.toFixed(2).replace('.', ',')})`),
      series: [
        { name: 'Neto', ref: A('B', scnStart, scnEnd), values: SCENARIOS.map(s => totals.net * s.factor) },
        { name: 'IVA', ref: A('C', scnStart, scnEnd), values: SCENARIOS.map(s => totals.net * s.factor * pct.iva) },
      ],
      anchor: { col: 4, row: 41, width: 8, height: 17 },
    },
  ];
  return addChartsToXlsx(buffer as ArrayBuffer, charts);
}

export async function exportQuoteExcel(data: QuoteData, issuer: Issuer): Promise<void> {
  const blob = await buildQuoteWorkbook(data, issuer);
  saveAs(blob, `${quoteFilename(data)}.xlsx`);
}

function titleRow(ws: ExcelJS.Worksheet, text: string, span: number) {
  ws.mergeCells(1, 1, 1, span);
  const cell = ws.getCell(1, 1);
  cell.value = text;
  cell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  cell.fill = solid(NAVY);
  cell.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 26;
}

function headerRow(ws: ExcelJS.Worksheet, rowNumber: number, labels: string[]) {
  const row = ws.getRow(rowNumber);
  labels.forEach((label, i) => {
    const cell = row.getCell(i + 1);
    cell.value = label;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = solid(NAVY_LIGHT);
    cell.border = boxed;
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  row.height = 20;
}

function formatDate(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return d && m && y ? `${d}-${m}-${y}` : iso;
}

// ─── PDF (documento formal para el cliente) ─────────────────────────────────

export async function buildQuotePdf(data: QuoteData, issuer: Issuer): Promise<Blob> {
  const totals = computeQuote(data);
  const lines = sortedBySection(data.lines.filter(l => l.description.trim() || lineTotal(l) > 0));
  const numbered = numberLines(lines);
  const pdf = makePdfUnicodeSafe(new jsPDF({ unit: 'mm', format: 'a4' }));
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 16;
  const navy: [number, number, number] = [12, 45, 78];
  const logo = issuer.logoUrl ? await loadImage(issuer.logoUrl) : null;
  const signature = issuer.signatureUrl ? await loadImage(issuer.signatureUrl) : null;
  let y = 0;

  const header = () => {
    if (logo) {
      const s = fitInside(logo.width, logo.height, 38, 14);
      pdf.addImage(logo.dataUrl, logo.type === 'png' ? 'PNG' : 'JPEG', W - M - s.width, 8, s.width, s.height);
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(...navy);
    pdf.text(issuer.companyName.toUpperCase(), M, 12);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text([issuer.companyRut && `RUT ${issuer.companyRut}`, issuer.giro].filter(Boolean).join(' · '), M, 16);
    pdf.setDrawColor(...navy);
    pdf.setLineWidth(0.6);
    pdf.line(M, 24, W - M, 24);
    y = 31;
  };
  const ensure = (needed: number) => {
    if (y + needed > H - 20) { pdf.addPage(); header(); }
  };
  const heading = (text: string) => {
    ensure(14);
    pdf.setFillColor(...navy);
    pdf.rect(M, y - 4.5, W - 2 * M, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(255, 255, 255);
    pdf.text(text, M + 2, y);
    y += 7;
  };
  const paragraph = (text: string, opts: { size?: number; bullet?: boolean; bold?: boolean; color?: [number, number, number] } = {}) => {
    pdf.setFont('helvetica', opts.bold ? 'bold' : 'normal');
    pdf.setFontSize(opts.size ?? 9);
    pdf.setTextColor(...(opts.color ?? [30, 41, 59]));
    const indent = opts.bullet ? 5 : 0;
    const wrapped = pdf.splitTextToSize(text, W - 2 * M - indent) as string[];
    wrapped.forEach((line, i) => {
      ensure(5);
      if (opts.bullet && i === 0) pdf.text('•', M + 1, y);
      pdf.text(line, M + indent, y);
      y += 4.4;
    });
    y += 1;
  };

  header();
  // Título
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.3);
  const titleLines = pdf.splitTextToSize(data.title.toUpperCase(), W - 2 * M - 10) as string[];
  const boxH = 16 + (data.replaces ? 5 : 0) + titleLines.length * 5;
  pdf.rect(M, y - 5, W - 2 * M, boxH);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(...navy);
  pdf.text(`COTIZACIÓN N° ${data.number}`, W / 2, y + 2, { align: 'center' });
  y += 8;
  if (data.replaces) {
    pdf.setFontSize(10);
    pdf.text(`EN REEMPLAZO DE LA COTIZACIÓN N° ${data.replaces}`, W / 2, y, { align: 'center' });
    y += 5;
  }
  pdf.setFontSize(10.5);
  pdf.setTextColor(30, 41, 59);
  titleLines.forEach(l => { pdf.text(l, W / 2, y, { align: 'center' }); y += 5; });
  y += 6;

  // Cliente
  heading('1. ANTECEDENTES DEL CLIENTE');
  const clientRows: [string, string][] = [
    ['Cliente', data.client.name], ['RUT', data.client.rut], ['Contacto', [data.client.contact, data.client.email, data.client.phone].filter(Boolean).join(' · ')],
    ['Dirección de la obra', data.client.address], ['Fecha', formatDate(data.date)],
  ];
  clientRows.forEach(([k, v]) => {
    ensure(5);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(26, 74, 122);
    pdf.text(k, M + 1, y);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(30, 41, 59);
    pdf.text(pdf.splitTextToSize(v || '—', W - 2 * M - 48) as string[], M + 46, y);
    y += 5;
  });
  y += 3;

  heading('2. ALCANCES DE LA COTIZACIÓN');
  data.scope.filter(Boolean).forEach(s => paragraph(s, { bullet: true }));
  y += 2;

  // Cuadro de precios
  heading('3. CUADRO DE PRECIOS');
  const cols = [
    { label: 'Ítem', w: 12, align: 'left' as const },
    { label: 'Descripción', w: 78, align: 'left' as const },
    { label: 'Unid.', w: 12, align: 'center' as const },
    { label: 'Cant.', w: 14, align: 'right' as const },
    { label: 'P. unitario', w: 24, align: 'right' as const },
    { label: 'Total', w: 24, align: 'right' as const },
    { label: 'Plazo', w: 14, align: 'center' as const },
  ];
  const tableHeader = () => {
    ensure(10);
    let x = M;
    pdf.setFillColor(26, 74, 122);
    pdf.rect(M, y - 4, W - 2 * M, 6.5, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(255, 255, 255);
    cols.forEach(c => {
      const tx = c.align === 'right' ? x + c.w - 1.5 : c.align === 'center' ? x + c.w / 2 : x + 1.5;
      pdf.text(c.label, tx, y, { align: c.align });
      x += c.w;
    });
    y += 5;
  };
  tableHeader();
  let currentSection = '';
  numbered.forEach(({ line, item }) => {
    const section = line.section.trim() || 'General';
    if (section !== currentSection) {
      currentSection = section;
      ensure(12);
      pdf.setFillColor(238, 244, 251);
      pdf.rect(M, y - 3.6, W - 2 * M, 5.6, 'F');
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5); pdf.setTextColor(...navy);
      const sectionTotal = totals.bySection.find(s => s.section === section)?.total ?? 0;
      pdf.text(section.toUpperCase(), M + 1.5, y);
      pdf.text(clp(sectionTotal), W - M - 15.5, y, { align: 'right' });
      y += 5.4;
    }
    const desc = pdf.splitTextToSize(line.description || '—', cols[1].w - 3) as string[];
    const rowH = Math.max(5, desc.length * 3.7 + 1.6);
    if (y + rowH > H - 20) { pdf.addPage(); header(); tableHeader(); }
    const values = [item, '', line.unit, num(line.quantity).toLocaleString('es-CL'), clp(num(line.unitPrice)), clp(lineTotal(line)), line.days ? `${line.days} d` : ''];
    let x = M;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(30, 41, 59);
    cols.forEach((c, i) => {
      if (i === 1) pdf.text(desc, x + 1.5, y);
      else {
        const tx = c.align === 'right' ? x + c.w - 1.5 : c.align === 'center' ? x + c.w / 2 : x + 1.5;
        pdf.text(values[i], tx, y, { align: c.align });
      }
      x += c.w;
    });
    pdf.setDrawColor(226, 232, 240);
    pdf.line(M, y + rowH - 3.6, W - M, y + rowH - 3.6);
    y += rowH;
  });
  if (!numbered.length) paragraph('Sin partidas registradas.', { color: [100, 116, 139] });

  // Totales
  y += 3;
  const totalRows: [string, number, boolean][] = [
    ['Costo directo', totals.direct, false],
    [`Gastos generales (${data.params.generalExpensesPct}%)`, totals.generalExpenses, false],
    [`Contingencia (${data.params.contingencyPct}%)`, totals.contingency, false],
    [`Utilidad (${data.params.profitPct}%)`, totals.profit, false],
    ['NETO', totals.net, true],
    [`IVA (${data.params.ivaPct}%)`, totals.iva, false],
    ['PRECIO TOTAL + IVA', totals.total, true],
  ];
  ensure(totalRows.length * 6 + 14);
  const tx0 = W - M - 82;
  totalRows.forEach(([label, value, strong], i) => {
    const isLast = i === totalRows.length - 1;
    if (isLast) { pdf.setFillColor(...navy); pdf.rect(tx0, y - 4.2, 82, 6.5, 'F'); }
    else if (strong) { pdf.setFillColor(238, 244, 251); pdf.rect(tx0, y - 4.2, 82, 6.2, 'F'); }
    pdf.setFont('helvetica', strong ? 'bold' : 'normal');
    pdf.setFontSize(isLast ? 10 : 9);
    pdf.setTextColor(...(isLast ? [255, 255, 255] as [number, number, number] : [30, 41, 59] as [number, number, number]));
    pdf.text(label, tx0 + 2, y);
    pdf.text(clp(value), W - M - 2, y, { align: 'right' });
    y += 6.2;
  });
  y += 2;
  paragraph(`Son: ${amountInWords(totals.total)} (IVA incluido).`, { size: 8.5, color: [71, 85, 105] });

  // Gráfico de distribución (barras horizontales proporcionales)
  if (totals.byCategory.length) {
    ensure(18 + totals.byCategory.length * 7);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(...navy);
    pdf.text('Distribución del costo directo por categoría', M, y + 2);
    y += 7;
    const maxShare = Math.max(...totals.byCategory.map(c => c.share));
    const barMax = W - 2 * M - 80;
    totals.byCategory.forEach(c => {
      const hex = categoryColor(c.category);
      const rgb = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(30, 41, 59);
      pdf.text(c.category, M, y);
      pdf.setFillColor(...rgb);
      const w = Math.max(1, (c.share / (maxShare || 1)) * barMax);
      pdf.roundedRect(M + 32, y - 3.2, w, 4, 1, 1, 'F');
      pdf.setTextColor(71, 85, 105);
      pdf.text(`${(c.share * 100).toFixed(1).replace('.', ',')}%  ·  ${clp(c.total)}`, M + 34 + w, y);
      y += 6.5;
    });
    y += 2;
  }

  heading('4. CONDICIONES COMERCIALES');
  ([
    ['Moneda de cotización', data.commercial.currency],
    ['Condiciones de pago', data.commercial.paymentTerms],
    ['Validez de cotización', data.commercial.validity],
    ['Plazo de entrega', data.commercial.deliveryTerm || (totals.maxDays ? `${totals.maxDays} días hábiles` : '')],
  ] as [string, string][]).forEach(([k, v]) => {
    const wrapped = pdf.splitTextToSize(v || '—', W - 2 * M - 52) as string[];
    ensure(wrapped.length * 4.4 + 2);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(26, 74, 122);
    pdf.text(k, M + 1, y);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(30, 41, 59);
    pdf.text(wrapped, M + 52, y);
    y += wrapped.length * 4.4 + 1.5;
  });
  y += 2;
  const issuerBlock = [
    `Nombre: ${issuer.companyName}`,
    issuer.companyRut && `RUT: ${issuer.companyRut}`,
    issuer.companyAddress && `Dirección: ${issuer.companyAddress}`,
    issuer.giro && `Giro: ${issuer.giro}`,
    issuer.phone && `Fono: ${issuer.phone}`,
    ...(data.commercial.bankInfo ? data.commercial.bankInfo.split('\n') : []),
  ].filter(Boolean) as string[];
  ensure(issuerBlock.length * 4.4 + 6);
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(M, y - 4, W - 2 * M, issuerBlock.length * 4.4 + 3);
  issuerBlock.forEach(l => {
    pdf.setFont('helvetica', 'bolditalic'); pdf.setFontSize(8.5); pdf.setTextColor(30, 41, 59);
    pdf.text(l, M + 2, y);
    y += 4.4;
  });
  y += 5;

  if (data.exclusions.filter(Boolean).length) {
    heading('5. EXCLUSIONES');
    data.exclusions.filter(Boolean).forEach(s => paragraph(s, { bullet: true }));
  }

  // Firmas: emisor a la izquierda, aceptación del cliente a la derecha (si firmó).
  ensure(52);
  y += 6;
  if (data.notes) paragraph(data.notes, { size: 9 });
  ensure(40);
  const clientSignature = data.acceptance ? await loadImage(data.acceptance.imageUrl) : null;
  const signTop = y;
  const signBlock = (x: number, img: Awaited<ReturnType<typeof loadImage>>, lines: [string, ...string[]]) => {
    let by = signTop;
    if (img) {
      const s = fitInside(img.width, img.height, 50, 18);
      pdf.addImage(img.dataUrl, img.type === 'png' ? 'PNG' : 'JPEG', x, by + 18 - s.height, s.width, s.height);
    }
    by += 19;
    pdf.setDrawColor(100, 116, 139);
    pdf.line(x, by, x + 65, by);
    by += 4.5;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(30, 41, 59);
    pdf.text(lines[0], x, by);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8);
    lines.slice(1).forEach((line, i) => pdf.text(line, x, by + 4 + i * 4));
  };
  signBlock(M, signature, [issuer.personName || issuer.companyName, issuer.companyName]);
  if (data.acceptance) {
    const a = data.acceptance;
    const when = new Date(a.signedAt).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
    signBlock(W / 2 + 8, clientSignature, [a.name, ...(a.rut ? [`RUT ${a.rut}`] : []), `Acepta la cotización · ${when}`]);
  }
  y = signTop + 40;

  // Pie de página
  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    pdf.setPage(p);
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.3);
    pdf.line(M, H - 14, W - M, H - 14);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.setTextColor(100, 116, 139);
    pdf.text([issuer.companyName.toUpperCase(), issuer.companyAddress].filter(Boolean).join(' · '), M, H - 10);
    pdf.text(`Fono: ${issuer.phone}`, M, H - 6.5);
    pdf.text(`Cotización N° ${data.number} · Página ${p} de ${pages}`, W - M, H - 10, { align: 'right' });
  }
  return pdf.output('blob');
}

export async function exportQuotePdf(data: QuoteData, issuer: Issuer): Promise<void> {
  const blob = await buildQuotePdf(data, issuer);
  saveAs(blob, `${quoteFilename(data)}.pdf`);
}
