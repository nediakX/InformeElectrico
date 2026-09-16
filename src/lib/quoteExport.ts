import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';

export interface QuoteExcelLine { description: string; quantity: string; unit: string; unitPrice: string; }
export interface QuoteExcelData {
  projectName?: string;
  client: { name: string; rut: string; email: string; phone: string; address: string };
  scope: { description: string; startDate: string; duration: string; validity: string; notes: string };
  materials: QuoteExcelLine[];
  labor: { hours: string; rate: string };
}

export async function exportQuoteExcel(data: QuoteExcelData): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'InfoElec';
  workbook.created = new Date();
  const title = data.projectName || 'Proyecto sin nombre';
  const materialTotal = data.materials.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0);
  const laborTotal = (Number(data.labor.hours) || 0) * (Number(data.labor.rate) || 0);
  const navy = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF0C2D4E' } };
  const headerFont = { bold: true, color: { argb: 'FFFFFFFF' } };

  const proposal = workbook.addWorksheet('Propuesta', { views: [{ showGridLines: false }] });
  proposal.columns = [{ width: 30 }, { width: 72 }];
  proposal.mergeCells('A1:B1');
  proposal.getCell('A1').value = 'PROPUESTA ECONÓMICA';
  proposal.getCell('A1').font = { bold: true, size: 18, color: { argb: 'FFFFFFFF' } };
  proposal.getCell('A1').fill = navy;
  proposal.getCell('A1').alignment = { horizontal: 'center' };
  [['Proyecto', title], ['Cliente', data.client.name || 'Sin especificar'], ['RUT', data.client.rut || 'Sin especificar'], ['Correo', data.client.email || 'Sin especificar'], ['Teléfono', data.client.phone || 'Sin especificar'], ['Dirección', data.client.address || 'Sin especificar'], ['Alcance', data.scope.description || 'Sin especificar'], ['Inicio estimado', data.scope.startDate || 'Sin especificar'], ['Duración', data.scope.duration || 'Sin especificar'], ['Validez', data.scope.validity || '15 días']].forEach(([label, value]) => { const row = proposal.addRow([label, value]); row.getCell(1).font = { bold: true, color: { argb: 'FF1F4164' } }; });
  proposal.addRow([]);
  proposal.addRow(['RESUMEN DE COSTOS', 'MONTO']).eachCell(cell => { cell.font = headerFont; cell.fill = navy; });
  proposal.addRow(['Materiales y suministros', materialTotal]);
  proposal.addRow(['Mano de obra', laborTotal]);
  proposal.addRow(['TOTAL NETO', materialTotal + laborTotal]).eachCell(cell => { cell.font = { bold: true, size: 13 }; });
  proposal.addRow([]);
  proposal.addRow(['Condiciones y notas', data.scope.notes || 'Sin observaciones']);

  const materials = workbook.addWorksheet('Materiales', { views: [{ showGridLines: false }] });
  materials.columns = [{ header: 'Descripción', key: 'description', width: 42 }, { header: 'Cantidad', key: 'quantity', width: 12 }, { header: 'Unidad', key: 'unit', width: 14 }, { header: 'Precio unitario', key: 'unitPrice', width: 18 }, { header: 'Total', key: 'total', width: 18 }];
  materials.getRow(1).font = headerFont;
  materials.getRow(1).fill = navy;
  data.materials.forEach(line => materials.addRow({ description: line.description, quantity: Number(line.quantity) || 0, unit: line.unit, unitPrice: Number(line.unitPrice) || 0, total: (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) }));

  const labor = workbook.addWorksheet('Mano de obra', { views: [{ showGridLines: false }] });
  labor.columns = [{ width: 30 }, { width: 18 }];
  labor.addRow(['MANO DE OBRA', 'VALOR']).eachCell(cell => { cell.font = headerFont; cell.fill = navy; });
  labor.addRow(['Horas estimadas', Number(data.labor.hours) || 0]);
  labor.addRow(['Valor por hora', Number(data.labor.rate) || 0]);
  labor.addRow(['Total mano de obra', laborTotal]).eachCell(cell => { cell.font = { bold: true }; });

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer]), `cotizacion_${title.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, '_')}.xlsx`);
}
