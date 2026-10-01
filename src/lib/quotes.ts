import { uid } from './uid';
import { supabase } from './supabase';
import { Quote, QuoteCategory, QuoteData, QuoteLine, QuoteStatus, Report, UserProfile } from '../types';
import { correctiveWorkFor, summarizeLoads, formatMm2 } from './electrical';

export const QUOTE_CATEGORIES: QuoteCategory[] = ['Materiales', 'Equipos', 'Artefactos', 'Mano de obra', 'Ingeniería', 'Asesorías', 'Herramientas', 'Otros'];
export const QUOTE_UNITS = ['un', 'gl', 'm', 'm²', 'm³', 'kg', 'set', 'kWp', 'kWh', 'HH', 'jornada', 'día', 'mes'];

// ─── Cálculos ───────────────────────────────────────────────────────────────

/**
 * Interpreta montos escritos a la chilena: "1.250.000", "150,5", "$ 19.800".
 * Con coma, los puntos son separadores de miles; sin coma, un punto solo es
 * decimal si no tiene forma de miles (ej. "0.9" o "150.5").
 */
export const num = (value: string | number | undefined): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  let text = String(value ?? '').replace(/\$|\s/g, '');
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const lineTotal = (line: QuoteLine) => num(line.quantity) * num(line.unitPrice);

export interface QuoteTotals {
  byCategory: { category: QuoteCategory; total: number; share: number }[];
  bySection: { section: string; total: number }[];
  direct: number;
  generalExpenses: number;
  contingency: number;
  profit: number;
  net: number;
  iva: number;
  total: number;
  maxDays: number;
}

/**
 * Formación del precio (igual que la planilla de referencia):
 * costo directo → + gastos generales → + contingencia → + utilidad = neto → + IVA = total.
 * Los porcentajes de GG, contingencia y utilidad se aplican sobre el costo directo.
 */
export function computeQuote(data: QuoteData): QuoteTotals {
  const direct = data.lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const byCategory = QUOTE_CATEGORIES.map(category => {
    const total = data.lines.filter(l => l.category === category).reduce((s, l) => s + lineTotal(l), 0);
    return { category, total, share: direct ? total / direct : 0 };
  }).filter(c => c.total > 0);
  const sectionMap = new Map<string, number>();
  data.lines.forEach(line => {
    const key = line.section.trim() || 'General';
    sectionMap.set(key, (sectionMap.get(key) ?? 0) + lineTotal(line));
  });
  const generalExpenses = direct * data.params.generalExpensesPct / 100;
  const contingency = direct * data.params.contingencyPct / 100;
  const profit = direct * data.params.profitPct / 100;
  const net = direct + generalExpenses + contingency + profit;
  const iva = net * data.params.ivaPct / 100;
  const maxDays = data.lines.reduce((max, l) => Math.max(max, num(l.days)), 0);
  return {
    byCategory,
    bySection: [...sectionMap.entries()].map(([section, total]) => ({ section, total })),
    direct,
    generalExpenses,
    contingency,
    profit,
    net,
    iva,
    total: net + iva,
    maxDays,
  };
}

export const SCENARIOS = [
  { name: 'Económico', factor: 0.9, description: 'Optimización de materiales y alcance mínimo' },
  { name: 'Base', factor: 1, description: 'Escenario recomendado' },
  { name: 'Premium', factor: 1.15, description: 'Mayor estándar y redundancia' },
];

export const clp = (value: number) => `$${Math.round(value).toLocaleString('es-CL')}`;

// ─── Monto en palabras (formato usado en las cotizaciones de CM) ────────────

const UNITS = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function below1000(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'cien';
  const h = Math.floor(n / 100);
  const rest = n % 100;
  let text = HUNDREDS[h];
  if (rest) {
    const part = rest < 30 ? UNITS[rest] : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? ` y ${UNITS[rest % 10]}` : ''}`;
    text = text ? `${text} ${part}` : part;
  }
  return text;
}

export function amountInWords(value: number): string {
  let n = Math.round(Math.abs(value));
  if (n === 0) return 'cero pesos';
  const millions = Math.floor(n / 1_000_000);
  n %= 1_000_000;
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions) parts.push(millions === 1 ? 'un millón' : `${below1000(millions).replace(/uno$/, 'un')} millones`);
  if (thousands) parts.push(thousands === 1 ? 'mil' : `${below1000(thousands).replace(/uno$/, 'un')} mil`);
  if (rest) parts.push(below1000(rest));
  // "uno" se apocopa delante de "pesos": treinta y un pesos, veintiún pesos.
  const text = parts.join(' ').replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  const suffix = !thousands && !rest && millions ? 'de pesos' : 'pesos';
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} ${suffix}`;
}

// ─── Datos por defecto ──────────────────────────────────────────────────────

export function newQuoteLine(partial: Partial<QuoteLine> = {}): QuoteLine {
  return {
    id: `ql-${uid().slice(0, 8)}`,
    section: '1.0 Suministro e instalación',
    category: 'Materiales',
    description: '',
    unit: 'un',
    quantity: '1',
    unitPrice: '',
    days: '',
    ...partial,
  };
}

export const DEFAULT_SCOPE = [
  'Valor de la propuesta: todo lo descrito en esta propuesta está incluido en el valor indicado.',
  'Autorización de materiales: los insumos no considerados deberán contar con autorización previa del cliente.',
  'Personal calificado, herramientas y equipos certificados, con EPP adecuado para la tarea.',
  'Trabajos ejecutados conforme a la normativa vigente de la SEC (DS 8/2019 y pliegos RIC).',
];

export const DEFAULT_EXCLUSIONS = [
  'Obras civiles no descritas en el cuadro de precios.',
  'Trámites y derechos ante la empresa distribuidora, salvo que se indique expresamente.',
  'Cualquier requerimiento adicional deberá ser valorado y aprobado por el cliente.',
];

export function defaultQuoteData(report: Report, user: UserProfile | null, nextNumber: string): QuoteData {
  return {
    number: nextNumber,
    replaces: '',
    title: report.projectName ? `Servicios eléctricos – ${report.projectName}` : 'Servicios eléctricos',
    date: new Date().toISOString().slice(0, 10),
    client: {
      name: report.client,
      rut: report.clientRut,
      contact: '',
      email: '',
      phone: '',
      address: [report.address, report.commune, report.region].filter(Boolean).join(', '),
    },
    scope: [...DEFAULT_SCOPE],
    exclusions: [...DEFAULT_EXCLUSIONS],
    lines: [],
    params: { generalExpensesPct: 10, contingencyPct: 5, profitPct: 20, ivaPct: 19 },
    commercial: {
      currency: 'Peso chileno (CLP)',
      paymentTerms: '50 % anticipo, 50 % contra entrega de partidas según avance.',
      validity: '15 días',
      deliveryTerm: '',
      bankInfo: '',
    },
    notes: user?.name ? `Atte.\n${user.name}` : '',
  };
}

/**
 * Genera partidas a partir del informe técnico: trabajos a realizar/pendientes,
 * correcciones de observaciones sin trabajo asociado, ensayos y certificación.
 * Los precios quedan en 0 para que el usuario los complete (o use el catálogo).
 */
export function linesFromReport(report: Report): QuoteLine[] {
  const lines: QuoteLine[] = [];
  const works = [...report.worksTodo, ...report.worksPending];
  works.forEach(w => lines.push(newQuoteLine({ section: '1.0 Trabajos eléctricos', category: 'Mano de obra', description: w.text, unit: 'gl' })));

  if (!works.length) {
    report.observations
      .filter(o => o.severity !== 'Baja')
      .forEach(o => lines.push(newQuoteLine({ section: '1.0 Normalización de observaciones', category: 'Mano de obra', description: correctiveWorkFor(o), unit: 'gl' })));
  }

  const circuits = report.details?.loadCircuits ?? [];
  if (circuits.length) {
    const { results } = summarizeLoads(circuits);
    circuits.forEach((circuit, i) => {
      const r = results[i];
      if (r.conductorMm2) {
        const meters = Math.max(1, Math.ceil(Number(circuit.lengthM.replace(',', '.')) || 0)) * 3;
        lines.push(newQuoteLine({ section: '2.0 Materiales', category: 'Materiales', description: `Conductor ${formatMm2(r.conductorMm2)} mm² (fase, neutro y tierra) – ${circuit.name}`, unit: 'm', quantity: String(meters) }));
      }
      if (r.protectionA) {
        lines.push(newQuoteLine({ section: '2.0 Materiales', category: 'Materiales', description: `Protección termomagnética ${circuit.phase === 'tri' ? '3P' : '1P+N'} ${r.protectionA} A – ${circuit.name}`, unit: 'un' }));
      }
    });
  }

  if (report.type === 'verificacion' || report.type === 'inicial') {
    lines.push(newQuoteLine({ section: '3.0 Ingeniería y certificación', category: 'Ingeniería', description: 'Pruebas y ensayos (continuidad, aislación, puesta a tierra, diferenciales) con certificador calibrado', unit: 'gl' }));
    lines.push(newQuoteLine({ section: '3.0 Ingeniería y certificación', category: 'Ingeniería', description: 'Esquema unilineal, cuadro de cargas y declaración TE1 ante SEC', unit: 'gl' }));
  }
  return lines;
}

/** Partidas frecuentes para agregar con un clic (precios referenciales editables). */
export const LINE_CATALOG: Omit<QuoteLine, 'id' | 'section' | 'days'>[] = [
  { category: 'Materiales', description: 'Tablero de distribución metálico con cubierta cubre-equipos', unit: 'un', quantity: '1', unitPrice: '185000' },
  { category: 'Materiales', description: 'Interruptor termomagnético 1P+N 16 A curva C', unit: 'un', quantity: '1', unitPrice: '9500' },
  { category: 'Materiales', description: 'Protector diferencial 2P 25 A 30 mA', unit: 'un', quantity: '1', unitPrice: '32000' },
  { category: 'Materiales', description: 'Conductor EVA/libre de halógeno 2,5 mm² (rollo 100 m)', unit: 'un', quantity: '1', unitPrice: '54855' },
  { category: 'Materiales', description: 'Conductor EVA/libre de halógeno 4 mm² (rollo 100 m)', unit: 'un', quantity: '1', unitPrice: '86000' },
  { category: 'Materiales', description: 'Canalización conduit PVC 20 mm con accesorios', unit: 'm', quantity: '10', unitPrice: '1800' },
  { category: 'Materiales', description: 'Sistema de puesta a tierra (barra Cu 5/8" x 1,5 m, cámara y conexiones)', unit: 'gl', quantity: '1', unitPrice: '145000' },
  { category: 'Artefactos', description: 'Enchufe doble 10/16 A con tierra (completo)', unit: 'un', quantity: '1', unitPrice: '17225' },
  { category: 'Artefactos', description: 'Luminaria LED IP65 dormitorio/baño', unit: 'un', quantity: '1', unitPrice: '64250' },
  { category: 'Artefactos', description: 'Equipo autónomo de alumbrado de emergencia LED', unit: 'un', quantity: '1', unitPrice: '28000' },
  { category: 'Mano de obra', description: 'Maestro eléctrico', unit: 'jornada', quantity: '1', unitPrice: '85000' },
  { category: 'Mano de obra', description: 'Ayudante eléctrico', unit: 'jornada', quantity: '1', unitPrice: '45000' },
  { category: 'Ingeniería', description: 'Ingeniería eléctrica: memoria, cálculos y planos', unit: 'HH', quantity: '1', unitPrice: '45000' },
  { category: 'Asesorías', description: 'Asesoría normativa y expediente SEC (TE1)', unit: 'gl', quantity: '1', unitPrice: '180000' },
  { category: 'Otros', description: 'Flete y traslado de materiales', unit: 'gl', quantity: '1', unitPrice: '120000' },
];

// ─── Persistencia ───────────────────────────────────────────────────────────
// Tabla `quotes` (supabase/migrations/20261001_mejoras.sql). Si aún no existe,
// las cotizaciones se guardan en este dispositivo para no bloquear el trabajo.

interface QuoteRow {
  id: string;
  report_id: string;
  status: QuoteStatus;
  data: QuoteData;
  total: number | string;
  updated_at: string;
}

let quotesTableAvailable = true;
const localStoreKey = (userId: string) => `infoelec-qstore-${userId}`;

function isMissingTable(error: { code?: string; message?: string }): boolean {
  const message = error.message ?? '';
  return error.code === 'PGRST205' || error.code === '42P01' || (/quotes/i.test(message) && /schema cache|does not exist/i.test(message));
}

function readLocalQuotes(userId: string): Quote[] {
  try { return JSON.parse(localStorage.getItem(localStoreKey(userId)) || '[]'); } catch { return []; }
}

function writeLocalQuotes(userId: string, quotes: Quote[]) {
  localStorage.setItem(localStoreKey(userId), JSON.stringify(quotes));
}

const rowToQuote = (row: QuoteRow): Quote => ({
  id: row.id,
  reportId: row.report_id,
  status: row.status,
  data: row.data,
  total: Number(row.total) || 0,
  updatedAt: row.updated_at,
});

export function quotesStoredLocally(): boolean {
  return !quotesTableAvailable;
}

export async function fetchQuotes(userId: string): Promise<Quote[]> {
  if (quotesTableAvailable) {
    const { data, error } = await supabase.from('quotes').select('*').order('updated_at', { ascending: false });
    if (!error) {
      const cloud = (data as QuoteRow[]).map(rowToQuote);
      const pendingLocal = readLocalQuotes(userId);
      return pendingLocal.length ? uploadLocalQuotes(userId, cloud, pendingLocal) : cloud;
    }
    if (!isMissingTable(error)) throw error;
    quotesTableAvailable = false;
    console.warn('[InfoElec] La tabla "quotes" no existe. Aplica supabase/migrations/20261001_mejoras.sql; mientras tanto las cotizaciones se guardan en este dispositivo.');
  }
  return readLocalQuotes(userId);
}

/**
 * Tras aplicar la migración: sube las cotizaciones que estaban guardadas solo en
 * este dispositivo y las borra del almacenamiento local. Las que fallen (por
 * ejemplo, si su proyecto fue eliminado) se conservan localmente y se muestran igual.
 */
async function uploadLocalQuotes(userId: string, cloud: Quote[], local: Quote[]): Promise<Quote[]> {
  const uploaded: Quote[] = [];
  const failed: Quote[] = [];
  const usedNumbers = new Set(cloud.map(q => q.data.number));
  for (const quote of local) {
    // Si el número ya existe en la nube, se le agrega un sufijo para no chocar con el índice único.
    let number = quote.data.number;
    for (let n = 2; usedNumbers.has(number); n += 1) number = `${quote.data.number}-${n}`;
    const payload = { user_id: userId, report_id: quote.reportId, status: quote.status, data: { ...quote.data, number }, total: Math.round(quote.total) };
    const { data, error } = await supabase.from('quotes').insert(payload).select('*').single();
    if (error) {
      console.warn('[InfoElec] No se pudo sincronizar la cotización local', quote.data.number, error.message);
      failed.push(quote);
    } else {
      usedNumbers.add(number);
      uploaded.push(rowToQuote(data as QuoteRow));
    }
  }
  try { writeLocalQuotes(userId, failed); } catch { /* sin storage */ }
  if (uploaded.length) console.info(`[InfoElec] ${uploaded.length} cotización(es) locales sincronizadas con la nube.`);
  return [...uploaded, ...cloud, ...failed].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveQuote(userId: string, quote: Omit<Quote, 'id' | 'updatedAt'> & { id?: string }): Promise<Quote> {
  const payload = { report_id: quote.reportId, status: quote.status, data: quote.data, total: Math.round(quote.total) };
  if (quotesTableAvailable) {
    // Una cotización con id "local-…" nunca estuvo en la nube: se inserta como nueva.
    const isCloudId = quote.id && !quote.id.startsWith('local-');
    if (quote.id && !isCloudId) writeLocalQuotes(userId, readLocalQuotes(userId).filter(q => q.id !== quote.id));
    const query = isCloudId
      ? supabase.from('quotes').update(payload).eq('id', quote.id).select('*').single()
      : supabase.from('quotes').insert({ user_id: userId, ...payload }).select('*').single();
    const { data, error } = await query;
    if (!error) return rowToQuote(data as QuoteRow);
    if (!isMissingTable(error)) throw error;
    quotesTableAvailable = false;
  }
  const quotes = readLocalQuotes(userId);
  const saved: Quote = { ...quote, id: quote.id ?? `local-${uid()}`, updatedAt: new Date().toISOString() };
  writeLocalQuotes(userId, [saved, ...quotes.filter(q => q.id !== saved.id)]);
  return saved;
}

export async function deleteQuote(userId: string, id: string): Promise<void> {
  if (quotesTableAvailable && !id.startsWith('local-')) {
    const { error } = await supabase.from('quotes').delete().eq('id', id);
    if (error && !isMissingTable(error)) throw error;
  }
  writeLocalQuotes(userId, readLocalQuotes(userId).filter(q => q.id !== id));
}

/** Correlativo: siguiente número mayor a todos los existentes (ej. 505 → 506). */
export function nextQuoteNumber(quotes: Quote[], start = 1): string {
  const max = quotes.reduce((m, q) => Math.max(m, parseInt(q.data.number, 10) || 0), start - 1);
  return String(max + 1);
}
