import JSZip from 'jszip';

/**
 * ExcelJS no soporta gráficos, así que se inyectan gráficos nativos de Excel
 * (DrawingML) directamente en el .xlsx ya generado. Los gráficos referencian
 * rangos de celdas, por lo que se actualizan solos si el usuario edita la planilla.
 * Cada serie incluye una caché con los valores actuales para que el gráfico se vea
 * aunque el programa no recalcule al abrir.
 */

export type ChartKind = 'doughnut' | 'column' | 'bar' | 'stackedColumn';

export interface ChartSeries {
  name: string;
  /** Rango de valores, ej. "'Análisis'!$B$4:$B$9". */
  ref: string;
  values: number[];
  color?: string;
  /** Color por punto (dona): mantiene el color de cada categoría en toda la app. */
  pointColors?: string[];
}

export interface ChartSpec {
  sheet: string;
  kind: ChartKind;
  title: string;
  categoriesRef: string;
  categories: string[];
  series: ChartSeries[];
  /** Posición en celdas (0-based): esquina superior izquierda y tamaño. */
  anchor: { col: number; row: number; width: number; height: number };
  numberFormat?: string;
  showPercent?: boolean;
}

import { CATEGORICAL } from './palette';

export { CATEGORICAL };
const INK = '334155';
const GRID = 'E2E8F0';

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function strCache(values: string[]): string {
  return `<c:strCache><c:ptCount val="${values.length}"/>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache>`;
}

function numCache(values: number[], format: string): string {
  return `<c:numCache><c:formatCode>${esc(format)}</c:formatCode><c:ptCount val="${values.length}"/>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${Number.isFinite(v) ? v : 0}</c:v></c:pt>`).join('')}</c:numCache>`;
}

const fill = (hex: string) => `<c:spPr><a:solidFill><a:srgbClr val="${hex}"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr>`;

const textProps = (size = 900, bold = false, color = INK) =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="es-CL"/></a:p></c:txPr>`;

function title(text: string): string {
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="es-CL" sz="1200" b="1"><a:solidFill><a:srgbClr val="0C2D4E"/></a:solidFill></a:rPr><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`;
}

function dataLabels(opts: { value?: boolean; percent?: boolean; category?: boolean; format?: string; position?: string }): string {
  return `<c:dLbls>${opts.format ? `<c:numFmt formatCode="${esc(opts.format)}" sourceLinked="0"/>` : ''}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textProps(800, false)}${opts.position ? `<c:dLblPos val="${opts.position}"/>` : ''}<c:showLegendKey val="0"/><c:showVal val="${opts.value ? 1 : 0}"/><c:showCatName val="${opts.category ? 1 : 0}"/><c:showSerName val="0"/><c:showPercent val="${opts.percent ? 1 : 0}"/><c:showBubbleSize val="0"/>${opts.percent && opts.category ? '<c:separator>\n</c:separator>' : ''}<c:showLeaderLines val="${opts.percent ? 1 : 0}"/></c:dLbls>`;
}

function axes(kind: ChartKind, format: string): string {
  const horizontal = kind === 'bar';
  const catPos = horizontal ? 'l' : 'b';
  const valPos = horizontal ? 'b' : 'l';
  const lineNone = '<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>';
  return `<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="${horizontal ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${catPos}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>${textProps(800)}<c:crossAx val="5002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
    + `<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${valPos}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="${GRID}"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${esc(format)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${lineNone}${textProps(800, false, '64748B')}<c:crossAx val="5001"/><c:crosses val="${horizontal ? 'max' : 'autoZero'}"/><c:crossBetween val="between"/></c:valAx>`;
}

export function chartXml(spec: ChartSpec): string {
  const format = spec.numberFormat ?? '"$"#,##0';
  const cat = `<c:cat><c:strRef><c:f>${esc(spec.categoriesRef)}</c:f>${strCache(spec.categories)}</c:strRef></c:cat>`;
  const seriesName = (s: ChartSeries) => `<c:tx><c:v>${esc(s.name)}</c:v></c:tx>`;
  const val = (s: ChartSeries) => `<c:val><c:numRef><c:f>${esc(s.ref)}</c:f>${numCache(s.values, format)}</c:numRef></c:val>`;
  let plot: string;

  if (spec.kind === 'doughnut') {
    const s = spec.series[0];
    const points = spec.categories.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/>${fill(s.pointColors?.[i] ?? CATEGORICAL[i % CATEGORICAL.length])}</c:dPt>`).join('');
    plot = `<c:doughnutChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/>${seriesName(s)}${points}${dataLabels({ percent: true, format: '0.0%' })}${cat}${val(s)}</c:ser><c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`;
  } else {
    const stacked = spec.kind === 'stackedColumn';
    const sers = spec.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${seriesName(s)}${fill(s.color ?? (spec.series.length === 1 ? '0C2D4E' : CATEGORICAL[i]))}<c:invertIfNegative val="0"/>${dataLabels({ value: true, format: '[>=1000000]"$"#,##0.0,,"M";"$"#,##0', position: stacked ? 'ctr' : 'outEnd' })}${cat}${val(s)}</c:ser>`).join('');
    plot = `<c:barChart><c:barDir val="${spec.kind === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${sers}<c:gapWidth val="${stacked ? 60 : 70}"/>${stacked ? '<c:overlap val="100"/>' : ''}<c:axId val="5001"/><c:axId val="5002"/></c:barChart>${axes(spec.kind, format)}`;
  }

  const showLegend = spec.kind === 'doughnut' || spec.series.length > 1;
  const legend = showLegend ? `<c:legend><c:legendPos val="${spec.kind === 'doughnut' ? 'r' : 'b'}"/><c:overlay val="0"/>${textProps(850)}</c:legend>` : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:lang val="es-CL"/><c:roundedCorners val="0"/><c:chart>${title(spec.title)}<c:plotArea><c:layout/>${plot}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr>${textProps(900)}</c:chartSpace>`;
}

function anchorXml(spec: ChartSpec, relId: string, shapeId: number): string {
  const { col, row, width, height } = spec.anchor;
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${col + width}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row + height}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${shapeId}" name="${esc(spec.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${relId}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
}

const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

function nextRelId(relsXml: string): string {
  const ids = [...relsXml.matchAll(/Id="rId(\d+)"/g)].map(m => Number(m[1]));
  return `rId${(ids.length ? Math.max(...ids) : 0) + 1}`;
}

function addRel(relsXml: string, id: string, type: string, target: string): string {
  return relsXml.replace('</Relationships>', `<Relationship Id="${id}" Type="${REL_NS}/${type}" Target="${target}"/></Relationships>`);
}

const emptyRels = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${PKG_REL_NS}"></Relationships>`;

/** Inserta los gráficos en el libro y devuelve el nuevo .xlsx. */
export async function addChartsToXlsx(buffer: ArrayBuffer, charts: ChartSpec[]): Promise<Blob> {
  const zip = await JSZip.loadAsync(buffer);
  const workbookXml = await zip.file('xl/workbook.xml')!.async('string');
  const workbookRels = await zip.file('xl/_rels/workbook.xml.rels')!.async('string');
  let contentTypes = await zip.file('[Content_Types].xml')!.async('string');

  const sheetPath = (name: string): string => {
    const sheetTag = [...workbookXml.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0]).find(tag => {
      const n = /name="([^"]*)"/.exec(tag)?.[1] ?? '';
      return n.replace(/&amp;/g, '&') === name;
    });
    const rid = sheetTag && /r:id="([^"]+)"/.exec(sheetTag)?.[1];
    const rel = rid && new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*>`).exec(workbookRels)?.[0];
    const target = rel && /Target="([^"]+)"/.exec(rel)?.[1];
    if (!target) throw new Error(`Hoja no encontrada: ${name}`);
    return `xl/${target.replace(/^\/?xl\//, '')}`;
  };

  let chartIndex = Object.keys(zip.files).filter(f => /^xl\/charts\/chart\d+\.xml$/.test(f)).length;
  let drawingIndex = Object.keys(zip.files).filter(f => /^xl\/drawings\/drawing\d+\.xml$/.test(f)).length;

  const bySheet = new Map<string, ChartSpec[]>();
  charts.forEach(c => bySheet.set(c.sheet, [...(bySheet.get(c.sheet) ?? []), c]));

  for (const [sheetName, specs] of bySheet) {
    const path = sheetPath(sheetName);
    const fileName = path.split('/').pop()!;
    const sheetRelsPath = `xl/worksheets/_rels/${fileName}.rels`;
    let sheetXml = await zip.file(path)!.async('string');
    let sheetRels = zip.file(sheetRelsPath) ? await zip.file(sheetRelsPath)!.async('string') : emptyRels();

    // ¿La hoja ya tiene un dibujo (por ejemplo, el logo insertado por ExcelJS)?
    let drawingPath: string;
    let drawingXml: string;
    const existing = /<drawing r:id="([^"]+)"/.exec(sheetXml);
    if (existing) {
      const rel = new RegExp(`<Relationship\\b[^>]*Id="${existing[1]}"[^>]*>`).exec(sheetRels)![0];
      const target = /Target="([^"]+)"/.exec(rel)![1];
      drawingPath = `xl/${target.replace(/^(\.\.\/|\/xl\/)/, '')}`;
      drawingXml = await zip.file(drawingPath)!.async('string');
    } else {
      drawingIndex += 1;
      drawingPath = `xl/drawings/drawing${drawingIndex}.xml`;
      drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"></xdr:wsDr>`;
      const relId = nextRelId(sheetRels);
      sheetRels = addRel(sheetRels, relId, 'drawing', `../drawings/drawing${drawingIndex}.xml`);
      const tag = `<drawing r:id="${relId}"/>`;
      const before = /<(legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/.exec(sheetXml);
      sheetXml = before ? sheetXml.replace(before[0], `${tag}${before[0]}`) : sheetXml.replace('</worksheet>', `${tag}</worksheet>`);
      if (!/xmlns:r=/.test(sheetXml.slice(0, 500))) sheetXml = sheetXml.replace('<worksheet ', `<worksheet xmlns:r="${REL_NS}" `);
      contentTypes = contentTypes.replace('</Types>', `<Override PartName="/${drawingPath}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
    }

    if (!/xmlns:r=/.test(drawingXml.slice(0, 600))) drawingXml = drawingXml.replace('<xdr:wsDr ', `<xdr:wsDr xmlns:r="${REL_NS}" `);
    const drawingRelsPath = drawingPath.replace('drawings/', 'drawings/_rels/') + '.rels';
    let drawingRels = zip.file(drawingRelsPath) ? await zip.file(drawingRelsPath)!.async('string') : emptyRels();
    let shapeId = 100 + chartIndex;

    for (const spec of specs) {
      chartIndex += 1;
      shapeId += 1;
      const chartPath = `xl/charts/chart${chartIndex}.xml`;
      zip.file(chartPath, chartXml(spec));
      contentTypes = contentTypes.replace('</Types>', `<Override PartName="/${chartPath}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
      const relId = nextRelId(drawingRels);
      drawingRels = addRel(drawingRels, relId, 'chart', `../charts/chart${chartIndex}.xml`);
      drawingXml = drawingXml.replace('</xdr:wsDr>', `${anchorXml(spec, relId, shapeId)}</xdr:wsDr>`);
    }

    zip.file(path, sheetXml);
    zip.file(sheetRelsPath, sheetRels);
    zip.file(drawingPath, drawingXml);
    zip.file(drawingRelsPath, drawingRels);
  }

  zip.file('[Content_Types].xml', contentTypes);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
}
