import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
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

function cleanFilename(filename: string): string {
  const cleaned = filename.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_');
  return cleaned || 'informe_electrico';
}

function reportTitle(report: Report): string {
  return report.projectName.trim() || 'Informe eléctrico';
}

function reportTypeLabel(type: Report['type']): string {
  return type === 'verificacion' ? 'Informe de Verificación' : type === 'inicial' ? 'Informe Inicial' : 'Informe de Imágenes';
}

function reportSections(report: Report, creator: ExportCreator): Array<{ title: string; lines: string[] }> {
  const sections: Array<{ title: string; lines: string[] }> = [
    {
      title: 'Responsable del informe',
      lines: [
        `Creador: ${creator.name || 'Sin especificar'}`,
        `Empresa: ${creator.company || 'Sin especificar'}`,
        `R.U.T.: ${creator.rut || 'Sin especificar'}`,
        `Licencia SEC: ${creator.licenseClass ? `Clase ${creator.licenseClass}` : 'Sin especificar'}`,
        `Contacto: ${[creator.email, creator.phone].filter(Boolean).join(' · ') || 'Sin especificar'}`,
      ],
    },
    {
      title: 'Identificación del proyecto',
      lines: [
        `Proyecto: ${report.projectName || 'Sin especificar'}`,
        `Cliente: ${report.client || 'Sin especificar'}${report.clientRut ? ` (${report.clientRut})` : ''}`,
        `Tipo de instalación: ${report.installationType || 'Sin especificar'}`,
        `Dirección: ${[report.address, report.commune, report.city, report.region].filter(Boolean).join(', ') || 'Sin especificar'}`,
        `Coordenadas UTM: ${[report.utmX, report.utmY].filter(Boolean).join(', ') || 'Sin especificar'}`,
        `Fecha: ${report.date || 'Sin especificar'}`,
      ],
    },
    {
      title: 'Normativa e instrumentos',
      lines: [
        `Normas aplicables: ${report.norms.join(', ') || 'Sin especificar'}`,
        ...(report.instruments.filter(instrument => instrument.selected).map(
          instrument => `Instrumento: ${instrument.name} ${instrument.model ? `(${instrument.model})` : ''}${instrument.calibrationDate ? ` - calibración ${instrument.calibrationDate}` : ''}`,
        )),
      ],
    },
    {
      title: 'Trabajos y observaciones',
      lines: [
        ...bulletLines('Trabajos realizados', report.worksRealized),
        ...bulletLines('Trabajos pendientes', report.worksPending),
        ...bulletLines('Trabajos por realizar', report.worksTodo),
        ...bulletLines('Observaciones', report.observations),
      ],
    },
    {
      title: 'Ensayos eléctricos',
      lines: report.tests.length
        ? report.tests.map(test => `${test.label}: ${test.value || 'Sin valor'} ${test.unit || ''} - ${test.status.replace('_', ' ')}`)
        : ['No se registraron ensayos.'],
    },
    {
      title: 'Registro fotográfico',
      lines: report.photos.length
        ? report.photos.slice().sort((a, b) => a.order - b.order).map((photo, index) => `${index + 1}. ${photo.caption || 'Sin descripción'}`)
        : ['No se registraron fotografías.'],
    },
  ];

  if (report.type === 'imagenes') {
    return sections.filter(section => ['Responsable del informe', 'Identificación del proyecto', 'Registro fotográfico'].includes(section.title));
  }

  if (report.type === 'inicial') {
    return sections.filter(section => section.title !== 'Ensayos eléctricos');
  }

  return sections;
}

function bulletLines(title: string, items: Report['observations']): string[] {
  return items.length ? [`${title}:`, ...items.map(item => `- ${item.text}`)] : [];
}

function docxTable(rows: Array<[string, string]>): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(([label, value]) => new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: label, bold: true })] })] }),
        new TableCell({ children: [new Paragraph(value)] }),
      ],
    })),
  });
}

function docxGrid(headers: string[], rows: string[][]): Table {
  const border = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
  const makeCell = (text: string, bold = false) => new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text, bold, size: 18 })] })],
  });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
    rows: [
      new TableRow({ children: headers.map(header => makeCell(header, true)) }),
      ...rows.map(row => new TableRow({ children: headers.map((_, index) => makeCell(row[index] || '')) })),
    ],
  });
}

function docxHeading(text: string): Paragraph {
  return new Paragraph({
    text,
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 220, after: 100 },
    border: { bottom: { color: '1F4164', size: 10, style: BorderStyle.SINGLE, space: 4 } },
  });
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

function coverLines(report: Report): Array<[string, string]> {
  return [
    ['Ubicación', [report.address, report.commune, report.city, report.region].filter(Boolean).join(', ') || 'Sin especificar'],
    ['Coordenadas UTM', [report.utmX, report.utmY].filter(Boolean).join(', ') || 'Sin especificar'],
    ['Tipo de instalación', report.installationType || 'Sin especificar'],
    ['Fecha', report.date || 'Sin especificar'],
  ];
}

async function exportDocx(report: Report, creator: ExportCreator, options: ExportOptions): Promise<void> {
  const sections = reportSections(report, creator);
  const children: Array<Paragraph | Table> = [
    new Paragraph({ text: reportTypeLabel(report.type).toUpperCase(), heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: { before: 800, after: 100 } }),
    new Paragraph({ text: 'INSTALACIÓN ELÉCTRICA', heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER }),
    new Paragraph({ text: reportTitle(report).toUpperCase(), alignment: AlignmentType.CENTER, spacing: { before: 360, after: 120 } }),
    new Paragraph({ text: [report.address, report.commune, report.region].filter(Boolean).join(' - ') || '[Dirección - Comuna - Región] ', alignment: AlignmentType.CENTER }),
    new Paragraph({ text: `Coordenadas UTM: ${report.utmX || '[X]'} ; ${report.utmY || '[Y]'}`, alignment: AlignmentType.CENTER }),
    new Paragraph({ text: (report.installationType || '[Tipo de instalación]').toUpperCase(), alignment: AlignmentType.CENTER, spacing: { before: 180, after: 360 } }),
    docxGrid(['Fecha', 'Revisión', 'Preparado por', 'Revisado / V°B°'], [[report.date || '[DD.MM.AAAA]', 'Rev. 00', creator.name || '[Nombre]', '[Nombre]']]),
    new Paragraph({ text: `${creator.licenseClass ? `Instalador Eléctrico Clase ${creator.licenseClass}` : 'Instalador Eléctrico'}${creator.rut ? ` / N° SEC: ${creator.rut}` : ''}`, alignment: AlignmentType.CENTER }),
    new Paragraph({ children: [new PageBreak()] }),
  ];

  if (options.includeIndex) {
    children.push(docxHeading('CONTROL DE REVISIONES'));
    children.push(docxGrid(['Rev.', 'Fecha', 'Descripción del cambio', 'Elaboró', 'Revisó'], [['00', report.date || '', 'Emisión inicial del informe', creator.name || '', '']]));
    children.push(docxHeading('ÍNDICE'));
    children.push(new Paragraph(sections.map((section, index) => `${index + 1}. ${section.title} ........................................ ${index + 4}`).join('\n')));
  }

  for (const section of sections) {
    children.push(docxHeading(section.title));
    children.push(docxGrid(['Descripción', 'Información'], section.lines.map(line => {
      const separator = line.indexOf(':');
      return separator > 0 ? [line.slice(0, separator), line.slice(separator + 1).trim()] as [string, string] : ['', line] as [string, string];
    })));
  }

  if (report.photos.length) {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(docxHeading('7. REGISTRO FOTOGRÁFICO'));
    const photos = report.photos.slice().sort((a, b) => a.order - b.order);
    for (let index = 0; index < photos.length; index += 2) {
      const photoCells: TableCell[] = [];
      for (const [offset, photo] of photos.slice(index, index + 2).entries()) {
        const image = await loadImage(photo.url);
        photoCells.push(new TableCell({ children: [
          ...(image ? [new Paragraph({ children: [new ImageRun({ data: image.data, transformation: { width: 245, height: 165 }, type: image.type })], alignment: AlignmentType.CENTER })] : []),
          new Paragraph({ text: `${index + offset + 1}. ${(photo.caption || 'Registro fotográfico').toUpperCase()}`, alignment: AlignmentType.CENTER }),
        ] }));
      }
      while (photoCells.length < 2) photoCells.push(new TableCell({ children: [new Paragraph('')] }));
      children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: photoCells })] }));
    }
  }

  children.push(docxHeading('8. CONCLUSIONES'));
  children.push(new Paragraph(report.worksPending.length ? report.worksPending.map(item => item.text).join(' ') : '[Resumen del estado de la instalación y recomendaciones.]'));
  children.push(docxHeading('9. DECLARACIÓN DE RESPONSABILIDAD'));
  children.push(new Paragraph('Se deja constancia de que las observaciones y trabajos señalados corresponden al estado verificado de la instalación a la fecha de inspección, conforme a la normativa vigente.'));
  children.push(docxHeading('10. FIRMAS'));
  children.push(docxGrid(['Instalador responsable', 'Revisor / mandante'], [[`${creator.name || '[Nombre]'}\nClase ${creator.licenseClass || '[ ]'}`, '[Nombre y cargo]']]));
  children.push(docxHeading('ANEXOS'));
  children.push(new Paragraph('Anexo A: Certificados de calibración de instrumentos.\nAnexo B: Certificados de materiales y protecciones.\nAnexo C: Planos y esquema unilineal.\nAnexo D: Registro fotográfico ampliado.'));

  const document = new Document({
    styles: { default: { document: { run: { font: 'Arial', size: 20 } } } },
    sections: [{ properties: { page: { margin: { top: 1100, right: 1200, bottom: 1100, left: 1200 } } }, footers: { default: new Footer({ children: [new Paragraph({ text: `Informe técnico de verificación eléctrica - ${reportTitle(report)} | Página`, alignment: AlignmentType.CENTER })] }) }, children }],
  });
  const blob = await Packer.toBlob(document);
  saveAs(blob, `${cleanFilename(options.filename)}.docx`);
}

function addPdfText(pdf: jsPDF, text: string, y: number): number {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const lines = pdf.splitTextToSize(text, pageWidth - 28) as string[];
  for (const line of lines) {
    if (y > 278) {
      pdf.addPage();
      y = 18;
    }
    pdf.text(line, 14, y);
    y += 6;
  }
  return y;
}

function pdfHeading(pdf: jsPDF, text: string, y: number): number {
  if (y > 260) { pdf.addPage(); y = 18; }
  pdf.setTextColor(31, 65, 100);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  y = addPdfText(pdf, text, y);
  pdf.setDrawColor(31, 65, 100);
  pdf.line(14, y, 196, y);
  pdf.setTextColor(0, 0, 0);
  return y + 5;
}

function pdfTable(pdf: jsPDF, headers: string[], rows: string[][], y: number): number {
  const width = 182 / headers.length;
  const draw = (items: string[], header: boolean) => {
    let x = 14;
    pdf.setFont('helvetica', header ? 'bold' : 'normal');
    pdf.setFontSize(7);
    items.forEach(item => {
      pdf.setFillColor(header ? 233 : 255, header ? 238 : 255, header ? 244 : 255);
      pdf.rect(x, y, width, 9, header ? 'FD' : 'S');
      pdf.text(pdf.splitTextToSize(item || '', width - 3) as string[], x + 1.5, y + 5);
      x += width;
    });
    y += 9;
  };
  draw(headers, true);
  rows.forEach(row => { if (y > 270) { pdf.addPage(); y = 18; draw(headers, true); } draw(row, false); });
  return y + 4;
}

async function exportPdf(report: Report, creator: ExportCreator, options: ExportOptions): Promise<void> {
  const pdf = new jsPDF();
  let y = 20;
  pdf.setFontSize(18);
  pdf.setFont('helvetica', 'bold');
  y = addPdfText(pdf, reportTypeLabel(report.type).toUpperCase(), y);
  pdf.setFontSize(14);
  y = addPdfText(pdf, 'PROYECTO ELÉCTRICO', y + 4);
  y = addPdfText(pdf, reportTitle(report), y + 2);
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  for (const [label, value] of coverLines(report)) y = addPdfText(pdf, `${label}: ${value}`, y + 1);
  y += 4;
  y = addPdfText(pdf, `Creado por: ${creator.name || 'Sin especificar'}`, y + 2);
  y = addPdfText(pdf, `Empresa: ${creator.company || 'Sin especificar'}`, y);
  y = addPdfText(pdf, `R.U.T.: ${creator.rut || 'Sin especificar'}`, y);
  y = addPdfText(pdf, `Licencia SEC: ${creator.licenseClass ? `Clase ${creator.licenseClass}` : 'Sin especificar'}`, y) + 8;

  pdf.addPage();
  y = 18;

  y = pdfHeading(pdf, 'CONTROL DE REVISIONES', y);
  y = pdfTable(pdf, ['Rev.', 'Fecha', 'Descripción del cambio', 'Elaboró', 'Revisó'], [['00', report.date || '', 'Emisión inicial del informe', creator.name || '', '']], y);
  if (options.includeIndex) {
    y = pdfHeading(pdf, 'ÍNDICE', y + 4);
    for (const [index, section] of reportSections(report, creator).entries()) y = addPdfText(pdf, `${index + 1}. ${section.title} ........................................ ${index + 4}`, y);
  }

  for (const section of reportSections(report, creator)) {
    y = pdfHeading(pdf, section.title, y + 8);
    y = pdfTable(pdf, ['Descripción', 'Información'], section.lines.map(line => {
      const separator = line.indexOf(':');
      return separator > 0 ? [line.slice(0, separator), line.slice(separator + 1).trim()] : ['', line];
    }), y);
  }

  if (report.photos.length) {
    pdf.addPage();
    y = 18;
    y = pdfHeading(pdf, '7. REGISTRO FOTOGRÁFICO', y);
    for (const [index, photo] of report.photos.slice().sort((a, b) => a.order - b.order).entries()) {
      const image = await loadImage(photo.url);
      if (image) {
        if (y > 195) {
          pdf.addPage();
          y = 18;
        }
        pdf.addImage(image.dataUrl, image.type === 'png' ? 'PNG' : 'JPEG', 20, y, 170, 105, undefined, 'FAST');
        y += 110;
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      y = addPdfText(pdf, `${index + 1}. ${(photo.caption || 'Registro fotográfico').toUpperCase()}`, y) + 8;
    }
  }

  y = pdfHeading(pdf, '8. CONCLUSIONES', y + 8);
  y = addPdfText(pdf, report.worksPending.length ? report.worksPending.map(item => item.text).join(' ') : '[Resumen del estado de la instalación y recomendaciones.]', y);
  y = pdfHeading(pdf, '9. DECLARACIÓN DE RESPONSABILIDAD', y + 8);
  y = addPdfText(pdf, 'Se deja constancia de que las observaciones y trabajos señalados corresponden al estado verificado de la instalación a la fecha de inspección, conforme a la normativa vigente.', y);
  y = pdfHeading(pdf, '10. FIRMAS', y + 8);
  pdfTable(pdf, ['Instalador responsable', 'Revisor / mandante'], [[`${creator.name || '[Nombre]'}\nClase ${creator.licenseClass || '[ ]'}`, '[Nombre y cargo]']], y);

  pdf.save(`${cleanFilename(options.filename)}.pdf`);
}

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
