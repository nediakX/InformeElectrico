import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import { jsPDF } from 'jspdf';
import { Report } from '../types';

export interface ExportOptions {
  includeIndex: boolean;
  includeCoverLogo: boolean;
  filename: string;
}

function cleanFilename(filename: string): string {
  const cleaned = filename.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_');
  return cleaned || 'informe_electrico';
}

function reportTitle(report: Report): string {
  return report.projectName.trim() || 'Informe eléctrico';
}

function reportSections(report: Report): Array<{ title: string; lines: string[] }> {
  return [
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
        ? report.photos.sort((a, b) => a.order - b.order).map((photo, index) => `${index + 1}. ${photo.caption || 'Sin descripción'} - ${photo.url}`)
        : ['No se registraron fotografías.'],
    },
  ];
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

async function exportDocx(report: Report, options: ExportOptions): Promise<void> {
  const sections = reportSections(report);
  const children: Array<Paragraph | Table> = [
    new Paragraph({ text: 'INFORME TÉCNICO ELÉCTRICO', heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER }),
    new Paragraph({ text: reportTitle(report), heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER }),
    new Paragraph({ text: `Tipo de informe: ${report.type}`, alignment: AlignmentType.CENTER }),
  ];

  if (options.includeIndex) {
    children.push(new Paragraph({ text: 'Contenido', heading: HeadingLevel.HEADING_1 }));
    children.push(new Paragraph(sections.map(section => section.title).join('\n')));
  }

  for (const section of sections) {
    children.push(new Paragraph({ text: section.title, heading: HeadingLevel.HEADING_1 }));
    children.push(docxTable(section.lines.map(line => {
      const separator = line.indexOf(':');
      return separator > 0 ? [line.slice(0, separator), line.slice(separator + 1).trim()] as [string, string] : ['', line] as [string, string];
    })));
  }

  const document = new Document({ sections: [{ children }] });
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

function exportPdf(report: Report, options: ExportOptions): void {
  const pdf = new jsPDF();
  let y = 20;
  pdf.setFontSize(18);
  pdf.setFont('helvetica', 'bold');
  y = addPdfText(pdf, 'INFORME TÉCNICO ELÉCTRICO', y);
  pdf.setFontSize(14);
  y = addPdfText(pdf, reportTitle(report), y + 4);
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  y = addPdfText(pdf, `Tipo de informe: ${report.type}`, y + 2) + 6;

  for (const section of reportSections(report)) {
    if (y > 265) {
      pdf.addPage();
      y = 18;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    y = addPdfText(pdf, section.title, y) + 2;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    for (const line of section.lines) y = addPdfText(pdf, line, y) + 1;
    y += 4;
  }

  pdf.save(`${cleanFilename(options.filename)}.pdf`);
}

export async function exportReport(report: Report, format: 'pdf' | 'docx', options: ExportOptions): Promise<void> {
  if (format === 'docx') {
    await exportDocx(report, options);
  } else {
    exportPdf(report, options);
  }
}
