import { supabase } from './supabase';
import { BulletItem, ExportRecord, Instrument, PhotoItem, Report, ReportDetails, ReportStatus, ReportType, TestResult, VoltageLevel } from '../types';

interface ReportRow {
  id: string;
  user_id: string;
  type: ReportType;
  status: ReportStatus;
  project_name: string;
  objective: string | null;
  scope: string | null;
  address: string;
  commune: string;
  city: string;
  region: string;
  utm_x: string;
  utm_y: string;
  client: string;
  client_rut: string;
  installation_type: string;
  report_date: string | null;
  norms: string[];
  instruments: Instrument[];
  observations: BulletItem[];
  works_realized: BulletItem[];
  works_pending: BulletItem[];
  works_todo: BulletItem[];
  tests: TestResult[];
  photos: PhotoItem[];
  plant_photo_url: string | null;
  schema_url: string | null;
  calc_url: string | null;
  cover_photo_url: string | null;
  export_history: ExportRecord[];
  wizard_step: number;
  updated_at: string;
  // Columnas agregadas por supabase/migrations/20261001_mejoras.sql (pueden no existir aún).
  voltage_level?: VoltageLevel | null;
  details?: ReportDetails | null;
}

// ─── Compatibilidad con bases de datos sin la migración aplicada ────────────
// Si la tabla no tiene alguna columna (por ejemplo objective, scope, details o
// voltage_level), la escritura se reintenta sin ella y su valor se guarda en
// este dispositivo para no perder datos. Al aplicar
// supabase/migrations/20261001_mejoras.sql todo pasa a guardarse en la nube.

const missingColumns = new Set<string>();
const LOCAL_DETAILS_PREFIX = 'infoelec-details-';

type LocalExtras = Record<string, unknown>;

function readLocalExtras(id: string): LocalExtras {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_DETAILS_PREFIX + id) || '{}') as LocalExtras;
    // Formato anterior: { details, voltageLevel }
    if ('voltageLevel' in raw && !('voltage_level' in raw)) raw.voltage_level = raw.voltageLevel;
    return raw;
  } catch {
    return {};
  }
}

function writeLocalExtras(id: string, values: LocalExtras) {
  if (!Object.keys(values).length) return;
  try {
    localStorage.setItem(LOCAL_DETAILS_PREFIX + id, JSON.stringify({ ...readLocalExtras(id), ...values }));
  } catch {
    // Almacenamiento lleno o bloqueado: no hay más que hacer.
  }
}

/** Extrae el nombre de la columna inexistente del mensaje de PostgREST/Postgres. */
function missingColumnFrom(error: { code?: string; message?: string }): string | null {
  const message = error.message ?? '';
  const match = /'([a-z0-9_]+)' column/i.exec(message) ?? /column\s+(?:[a-z0-9_]+\.)?"?([a-z0-9_]+)"?\s+does not exist/i.exec(message);
  return match ? match[1] : null;
}

export function rowToReport(row: ReportRow): Report {
  const photos = (row.photos ?? []).filter(photo => !photo.url.includes('picsum.photos'));
  const local = readLocalExtras(row.id);
  const pick = <K extends keyof ReportRow>(col: K) => (row[col] !== undefined ? row[col] : (local[col as string] as ReportRow[K] | undefined));
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    projectName: row.project_name ?? '',
    objective: pick('objective') ?? undefined,
    scope: pick('scope') ?? undefined,
    address: row.address ?? '',
    commune: row.commune ?? '',
    region: row.region ?? '',
    utmX: row.utm_x ?? '',
    utmY: row.utm_y ?? '',
    client: row.client ?? '',
    clientRut: row.client_rut ?? '',
    installationType: row.installation_type ?? '',
    voltageLevel: pick('voltage_level') ?? undefined,
    date: row.report_date ?? '',
    norms: row.norms ?? [],
    instruments: row.instruments ?? [],
    observations: row.observations ?? [],
    worksRealized: row.works_realized ?? [],
    worksPending: row.works_pending ?? [],
    worksTodo: row.works_todo ?? [],
    tests: row.tests ?? [],
    photos,
    plantPhotoUrl: row.plant_photo_url ?? undefined,
    schemaUrl: row.schema_url ?? undefined,
    calcUrl: row.calc_url ?? undefined,
    coverPhotoUrl: row.cover_photo_url && !row.cover_photo_url.includes('picsum.photos') ? row.cover_photo_url : undefined,
    lastSaved: row.updated_at,
    exportHistory: row.export_history ?? [],
    wizardStep: row.wizard_step ?? 1,
    details: pick('details') ?? {},
  };
}

/** Convierte un Report (o parte de él) a columnas de la tabla. */
function reportToRow(r: Partial<Report>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (r.type !== undefined) row.type = r.type;
  if (r.status !== undefined) row.status = r.status;
  if (r.projectName !== undefined) row.project_name = r.projectName;
  if (r.objective !== undefined) row.objective = r.objective || null;
  if (r.scope !== undefined) row.scope = r.scope || null;
  if (r.address !== undefined) row.address = r.address;
  if (r.commune !== undefined) row.commune = r.commune;
  if (r.region !== undefined) row.region = r.region;
  if (r.utmX !== undefined) row.utm_x = r.utmX;
  if (r.utmY !== undefined) row.utm_y = r.utmY;
  if (r.client !== undefined) row.client = r.client;
  if (r.clientRut !== undefined) row.client_rut = r.clientRut;
  if (r.installationType !== undefined) row.installation_type = r.installationType;
  if (r.date !== undefined) row.report_date = r.date || null;
  if (r.norms !== undefined) row.norms = r.norms;
  if (r.instruments !== undefined) row.instruments = r.instruments;
  if (r.observations !== undefined) row.observations = r.observations;
  if (r.worksRealized !== undefined) row.works_realized = r.worksRealized;
  if (r.worksPending !== undefined) row.works_pending = r.worksPending;
  if (r.worksTodo !== undefined) row.works_todo = r.worksTodo;
  if (r.tests !== undefined) row.tests = r.tests;
  if (r.photos !== undefined) row.photos = r.photos;
  if (r.plantPhotoUrl !== undefined) row.plant_photo_url = r.plantPhotoUrl || null;
  if (r.schemaUrl !== undefined) row.schema_url = r.schemaUrl || null;
  if (r.calcUrl !== undefined) row.calc_url = r.calcUrl || null;
  if (r.coverPhotoUrl !== undefined) row.cover_photo_url = r.coverPhotoUrl || null;
  if (r.exportHistory !== undefined) row.export_history = r.exportHistory;
  if (r.wizardStep !== undefined) row.wizard_step = r.wizardStep;
  if (r.voltageLevel !== undefined) row.voltage_level = r.voltageLevel || null;
  if (r.details !== undefined) row.details = r.details;
  return row;
}

type WriteResult = PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;

/** Ejecuta la escritura; si falta alguna columna, la omite, reintenta y guarda ese valor localmente. */
async function writeWithFallback(write: (row: Record<string, unknown>) => WriteResult, patch: Partial<Report>): Promise<ReportRow> {
  const full = reportToRow(patch);
  const withoutMissing = () => Object.fromEntries(Object.entries(full).filter(([col]) => !missingColumns.has(col)));
  let { data, error } = await write(withoutMissing());
  // Una columna por intento: PostgREST informa solo la primera que no encuentra.
  for (let attempt = 0; error && attempt < 10; attempt += 1) {
    const column = missingColumnFrom(error);
    if (!column || missingColumns.has(column) || !(column in full)) break;
    missingColumns.add(column);
    console.warn(`[InfoElec] La tabla "reports" no tiene la columna "${column}". Aplica supabase/migrations/20261001_mejoras.sql; mientras tanto ese dato se guarda en este dispositivo.`);
    ({ data, error } = await write(withoutMissing()));
  }
  if (error) throw error;
  const row = data as ReportRow;
  writeLocalExtras(row.id, Object.fromEntries(Object.entries(full).filter(([col]) => missingColumns.has(col))));
  return row;
}

export async function fetchReports(): Promise<Report[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  const rows = data as ReportRow[];
  await uploadLocalExtras(rows);
  return rows.map(rowToReport);
}

/**
 * Tras aplicar la migración: los valores que se guardaron en el dispositivo
 * porque faltaba la columna (objetivo, alcance, tensión, datos técnicos) se
 * suben a la nube y se eliminan del almacenamiento local. Solo se completa lo
 * que en la nube está vacío, para no pisar datos editados desde otro equipo.
 */
async function uploadLocalExtras(rows: ReportRow[]) {
  const record = (row: ReportRow) => row as unknown as Record<string, unknown>;
  const isEmpty = (v: unknown) => v === null || v === '' || (typeof v === 'object' && v !== null && !Array.isArray(v) && !Object.keys(v).length);
  for (const row of rows) {
    const local = readLocalExtras(row.id);
    const columns = Object.keys(local).filter(col => col !== 'voltageLevel');
    if (!columns.length) continue;
    // Si la columna sigue sin existir en la nube, el dato se queda en el dispositivo.
    const available = columns.filter(col => col in record(row));
    if (!available.length) continue;
    const patch = Object.fromEntries(available.filter(col => isEmpty(record(row)[col]) && !isEmpty(local[col])).map(col => [col, local[col]]));
    if (Object.keys(patch).length) {
      const { error } = await supabase.from('reports').update(patch).eq('id', row.id);
      if (error) { console.warn('[InfoElec] No se pudieron sincronizar datos locales del informe', row.id, error.message); continue; }
      Object.assign(row, patch);
    }
    const remaining = Object.fromEntries(columns.filter(col => !available.includes(col)).map(col => [col, local[col]]));
    try {
      if (Object.keys(remaining).length) localStorage.setItem(LOCAL_DETAILS_PREFIX + row.id, JSON.stringify(remaining));
      else localStorage.removeItem(LOCAL_DETAILS_PREFIX + row.id);
    } catch { /* sin storage */ }
  }
}

export async function createReport(userId: string, report: Partial<Report>): Promise<Report> {
  const row = await writeWithFallback(
    values => supabase.from('reports').insert({ user_id: userId, ...values }).select('*').single(),
    report,
  );
  return rowToReport(row);
}

export async function updateReport(id: string, patch: Partial<Report>): Promise<Report> {
  const row = await writeWithFallback(
    values => supabase.from('reports').update(values).eq('id', id).select('*').single(),
    patch,
  );
  return rowToReport(row);
}

export async function deleteReport(id: string): Promise<void> {
  const { error } = await supabase.from('reports').delete().eq('id', id);
  if (error) throw error;
  try { localStorage.removeItem(LOCAL_DETAILS_PREFIX + id); } catch { /* sin acceso a storage */ }
}

export async function duplicateReport(userId: string, source: Report): Promise<Report> {
  // No se copia el id ni la marca de guardado del original.
  const { id: _id, lastSaved: _lastSaved, ...rest } = source;
  return createReport(userId, {
    ...rest,
    projectName: `${source.projectName} (copia)`,
    status: 'borrador',
    exportHistory: [],
  });
}
