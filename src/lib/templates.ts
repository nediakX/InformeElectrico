import { supabase } from './supabase';
import { QuoteCategory, QuoteData, QuoteLine, QuoteTemplate } from '../types';
import { newQuoteLine } from './quotes';
import { uid } from './uid';

type TemplateLine = Omit<QuoteLine, 'id'>;

const L = (section: string, category: QuoteCategory, description: string, unit: string, quantity: string, unitPrice: string, days = ''): TemplateLine =>
  ({ section, category, description, unit, quantity, unitPrice, days });

// ─── Plantillas incluidas ────────────────────────────────────────────────────
// Precios tomados de la Cotización N°505 de CM Ingenierías (referenciales,
// se ajustan en cada cotización).

const MANTENCION_CASA_BC: QuoteTemplate = {
  id: 'builtin-mantencion-casa-bc',
  builtIn: true,
  name: 'Mantención casa + B/C',
  description: 'Basada en la Cotización N°505: cerámica, grifería, muros, pintura y circuitos eléctricos por unidad.',
  scope: [
    'Inspección del tablero de distribución dejándolo operativo (no incluye normalización).',
    'Valor de la propuesta: todo lo descrito en esta propuesta está incluido en el valor indicado.',
    'Autorización de materiales: los insumos no considerados deberán contar con autorización previa del cliente.',
    'Personal: maestros y ayudantes con herramientas y equipos certificados, EPP adecuado y vehículo.',
  ],
  exclusions: [
    'Trabajos en exterior (patios interior y exterior hacia la calle).',
    'Cambio de piso cerámico en la casa, salvo baños y baños de B/C.',
    'Protecciones de ventanas.',
    'Cambio de puertas interiores, salvo orden expresa del cliente.',
    'Cualquier requerimiento adicional deberá ser valorado y aprobado por la administración.',
  ],
  lines: [
    L('1.0 Cerámica en baños', 'Mano de obra', 'Instalación de cerámica 33x33 antideslizante en piso', 'm²', '18', '19800', '20'),
    L('1.0 Cerámica en baños', 'Mano de obra', 'Instalación de cerámica en ducha', 'm²', '8', '19800', '20'),
    L('1.0 Cerámica en baños', 'Mano de obra', 'Instalación de hormigón en ducha (1 m x 1 m)', 'm²', '1', '37221', '1'),
    L('1.0 Cerámica en baños', 'Mano de obra', 'Retiro de piso dañado (vinílico)', 'm²', '15', '5200', '1'),
    L('1.0 Cerámica en baños', 'Materiales', 'Suministro de cerámica 15x15 (cajas)', 'un', '6', '24990', '1'),
    L('1.0 Cerámica en baños', 'Materiales', 'Suministro de cerámica 33x33 (cajas)', 'un', '10', '39338', '2'),
    L('2.0 Artefactos y grifería', 'Artefactos', 'Suministro e instalación de kit de artefactos de baño', 'set', '1', '380000', '20'),
    L('2.0 Artefactos y grifería', 'Mano de obra', 'Retiro de kit existente autorizado', 'gl', '1', '25000', '20'),
    L('2.0 Artefactos y grifería', 'Artefactos', 'Llave monomando ducha', 'un', '1', '82220', '20'),
    L('2.0 Artefactos y grifería', 'Artefactos', 'Llave monomando lavaplatos', 'un', '1', '82220', '20'),
    L('2.0 Artefactos y grifería', 'Artefactos', 'Llave monomando lavamanos', 'un', '1', '82220', '20'),
    L('2.0 Artefactos y grifería', 'Materiales', 'Llaves de paso', 'un', '1', '17190', '20'),
    L('2.0 Artefactos y grifería', 'Materiales', 'Curva 90°', 'un', '2', '3520', '20'),
    L('2.0 Artefactos y grifería', 'Materiales', 'Rejilla de evacuación de agua', 'un', '1', '5990', '20'),
    L('2.0 Artefactos y grifería', 'Materiales', 'Kit de instalación PVC', 'set', '1', '14990', '20'),
    L('3.0 Reparación de muros y baño', 'Mano de obra', 'Reparación de muros por cara', 'm²', '24', '25380', '20'),
    L('3.0 Reparación de muros y baño', 'Mano de obra', 'Destapar baño', 'gl', '1', '255975', '1'),
    L('3.0 Reparación de muros y baño', 'Materiales', 'Puerta 85x200 con marco', 'un', '1', '132250', '20'),
    L('3.0 Reparación de muros y baño', 'Materiales', 'Yeso y lija', 'un', '3', '9250', '1'),
    L('4.0 Pintura', 'Materiales', 'Pintura látex blanco (tineta)', 'gl', '2', '129990'),
    L('4.0 Pintura', 'Materiales', 'Pintura óleo blanco antihongos', 'gl', '6', '105110'),
    L('4.0 Pintura', 'Materiales', 'Rodillos y brochas', 'set', '3', '44690'),
    L('4.0 Pintura', 'Materiales', 'Pasta muro', 'un', '2', '65450'),
    L('4.0 Pintura', 'Mano de obra', 'Pintar contorno de piezas', 'm²', '48', '12200', '1'),
    L('4.0 Pintura', 'Mano de obra', 'Pintar contorno de baño y marcos', 'm²', '26', '12200', '1'),
    L('4.0 Pintura', 'Mano de obra', 'Pintar cielo', 'm²', '16', '12200', '1'),
    L('5.0 Circuitos eléctricos', 'Artefactos', 'Cambio de enchufes dobles (completos)', 'un', '3', '17225'),
    L('5.0 Circuitos eléctricos', 'Artefactos', 'Cambio de módulo interruptor 9/12 (completo)', 'un', '2', '17225'),
    L('5.0 Circuitos eléctricos', 'Artefactos', 'Suministro e instalación de luminaria dormitorio y baño (IP65)', 'un', '2', '64250'),
    L('5.0 Circuitos eléctricos', 'Materiales', 'Cinta aislante PVC (blanca, negra, verde)', 'un', '6', '3200'),
    L('5.0 Circuitos eléctricos', 'Materiales', 'Bandeja Legrand', 'm', '3', '7200'),
    L('5.0 Circuitos eléctricos', 'Materiales', 'Caja de derivación (chuqui)', 'un', '4', '12000'),
    L('5.0 Circuitos eléctricos', 'Materiales', 'Cable EVA 2,5 mm² rojo (rollo 100 m)', 'un', '1', '54855'),
    L('5.0 Circuitos eléctricos', 'Materiales', 'Cable EVA 2,5 mm² blanco (rollo 100 m)', 'un', '1', '54855'),
    L('5.0 Circuitos eléctricos', 'Materiales', 'Cable EVA 2,5 mm² verde (rollo 100 m)', 'un', '1', '54855'),
  ],
};

const NORMALIZACION_ELECTRICA: QuoteTemplate = {
  id: 'builtin-normalizacion-electrica',
  builtIn: true,
  name: 'Normalización eléctrica casa habitación',
  description: 'Tablero, protecciones, diferencial, puesta a tierra, ensayos y declaración TE1.',
  scope: [
    'Trabajos ejecutados conforme a la normativa vigente de la SEC (DS 8/2019 y pliegos RIC).',
    'Incluye ensayos de continuidad, aislación, puesta a tierra y diferenciales con instrumentos calibrados.',
    'Autorización de materiales: los insumos no considerados deberán contar con autorización previa del cliente.',
  ],
  exclusions: [
    'Obras civiles no descritas en el cuadro de precios.',
    'Aumento de capacidad del empalme y trámites ante la distribuidora.',
  ],
  lines: [
    L('1.0 Tablero y protecciones', 'Materiales', 'Tablero de distribución metálico con cubierta cubre-equipos', 'un', '1', '185000', '5'),
    L('1.0 Tablero y protecciones', 'Materiales', 'Interruptor termomagnético 1P+N 16 A curva C', 'un', '4', '9500', '5'),
    L('1.0 Tablero y protecciones', 'Materiales', 'Protector diferencial 2P 25 A 30 mA', 'un', '2', '32000', '5'),
    L('1.0 Tablero y protecciones', 'Mano de obra', 'Montaje, conexionado y rotulación de tablero', 'jornada', '2', '85000', '5'),
    L('2.0 Alimentadores y circuitos', 'Materiales', 'Conductor libre de halógeno 4 mm² (rollo 100 m)', 'un', '1', '86000', '7'),
    L('2.0 Alimentadores y circuitos', 'Materiales', 'Conductor libre de halógeno 2,5 mm² (rollo 100 m)', 'un', '2', '54855', '7'),
    L('2.0 Alimentadores y circuitos', 'Materiales', 'Canalización conduit PVC 20 mm con accesorios', 'm', '30', '1800', '7'),
    L('2.0 Alimentadores y circuitos', 'Mano de obra', 'Maestro eléctrico', 'jornada', '4', '85000', '7'),
    L('2.0 Alimentadores y circuitos', 'Mano de obra', 'Ayudante eléctrico', 'jornada', '4', '45000', '7'),
    L('3.0 Puesta a tierra', 'Materiales', 'Sistema de puesta a tierra (barra Cu 5/8" x 1,5 m, cámara y conexiones)', 'gl', '1', '145000', '2'),
    L('4.0 Ensayos y certificación', 'Ingeniería', 'Pruebas y ensayos con certificador calibrado', 'gl', '1', '120000', '1'),
    L('4.0 Ensayos y certificación', 'Asesorías', 'Esquema unilineal, cuadro de cargas y declaración TE1 ante SEC', 'gl', '1', '180000', '5'),
  ],
};

export const BUILT_IN_TEMPLATES: QuoteTemplate[] = [MANTENCION_CASA_BC, NORMALIZACION_ELECTRICA];

// ─── Aplicar y crear ─────────────────────────────────────────────────────────

/** Agrega las partidas de la plantilla (o reemplaza las actuales) y suma alcances/exclusiones sin duplicar. */
export function applyTemplate(data: QuoteData, template: QuoteTemplate, mode: 'append' | 'replace'): QuoteData {
  const lines = template.lines.map(line => newQuoteLine(line));
  const merge = (current: string[], extra: string[]) => [...current, ...extra.filter(item => !current.includes(item))];
  return {
    ...data,
    lines: mode === 'replace' ? lines : [...data.lines, ...lines],
    scope: merge(data.scope, template.scope),
    exclusions: merge(data.exclusions, template.exclusions),
  };
}

export function templateFromQuote(name: string, description: string, data: QuoteData): Omit<QuoteTemplate, 'id'> {
  return {
    name: name.trim(),
    description: description.trim(),
    lines: data.lines
      .filter(line => line.description.trim())
      .map(({ id: _id, ...rest }) => rest),
    scope: data.scope.filter(Boolean),
    exclusions: data.exclusions.filter(Boolean),
  };
}

// ─── Persistencia (tabla quote_templates; respaldo local si falta) ──────────

interface TemplateRow {
  id: string;
  name: string;
  description: string;
  lines: TemplateLine[];
  scope: string[];
  exclusions: string[];
}

let tableAvailable = true;
const localKey = (userId: string) => `infoelec-templates-${userId}`;
const readLocal = (userId: string): QuoteTemplate[] => {
  try { return JSON.parse(localStorage.getItem(localKey(userId)) || '[]'); } catch { return []; }
};
const writeLocal = (userId: string, list: QuoteTemplate[]) => {
  try { localStorage.setItem(localKey(userId), JSON.stringify(list)); } catch { /* sin storage */ }
};
const missingTable = (e: { code?: string; message?: string }) => e.code === 'PGRST205' || e.code === '42P01';
const rowToTemplate = (r: TemplateRow): QuoteTemplate => ({ id: r.id, name: r.name, description: r.description, lines: r.lines ?? [], scope: r.scope ?? [], exclusions: r.exclusions ?? [] });

/** Plantillas propias del usuario (las incluidas se agregan en la vista). */
export async function fetchTemplates(userId: string): Promise<QuoteTemplate[]> {
  if (tableAvailable) {
    const { data, error } = await supabase.from('quote_templates').select('*').order('updated_at', { ascending: false });
    if (!error) return (data as TemplateRow[]).map(rowToTemplate);
    if (!missingTable(error)) throw error;
    tableAvailable = false;
  }
  return readLocal(userId);
}

export async function saveTemplate(userId: string, template: Omit<QuoteTemplate, 'id'>): Promise<QuoteTemplate> {
  const payload = { name: template.name, description: template.description, lines: template.lines, scope: template.scope, exclusions: template.exclusions };
  if (tableAvailable) {
    const { data, error } = await supabase.from('quote_templates').insert({ user_id: userId, ...payload }).select('*').single();
    if (!error) return rowToTemplate(data as TemplateRow);
    if (!missingTable(error)) throw error;
    tableAvailable = false;
  }
  const saved: QuoteTemplate = { id: `local-${uid()}`, ...payload };
  writeLocal(userId, [saved, ...readLocal(userId)]);
  return saved;
}

export async function deleteTemplate(userId: string, id: string): Promise<void> {
  if (tableAvailable && !id.startsWith('local-')) {
    const { error } = await supabase.from('quote_templates').delete().eq('id', id);
    if (error && !missingTable(error)) throw error;
  }
  writeLocal(userId, readLocal(userId).filter(t => t.id !== id));
}
