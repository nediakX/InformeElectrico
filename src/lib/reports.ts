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
// Si las columnas `details`/`voltage_level` todavía no existen, se guardan en
// este dispositivo para no perder datos y se reintenta la escritura sin ellas.

let extendedColumnsAvailable = true;
const LOCAL_DETAILS_PREFIX = 'infoelec-details-';

function readLocalExtras(id: string): { details?: ReportDetails; voltageLevel?: VoltageLevel } {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_DETAILS_PREFIX + id) || '{}');
  } catch {
    return {};
  }
}

function writeLocalExtras(id: string, patch: Partial<Report>) {
  if (patch.details === undefined && patch.voltageLevel === undefined) return;
  try {
    const current = readLocalExtras(id);
    localStorage.setItem(LOCAL_DETAILS_PREFIX + id, JSON.stringify({
      ...current,
      ...(patch.details !== undefined && { details: patch.details }),
      ...(patch.voltageLevel !== undefined && { voltageLevel: patch.voltageLevel }),
    }));
  } catch {
    // Almacenamiento lleno o bloqueado: no hay más que hacer.
  }
}

function isMissingColumnError(error: { code?: string; message?: string }): boolean {
  const m = (error.message ?? '').toLowerCase();
  return error.code === 'PGRST204' || error.code === '42703' || (m.includes('column') && (m.includes('details') || m.includes('voltage_level')));
}

export function rowToReport(row: ReportRow): Report {
  const photos = (row.photos ?? []).filter(photo => !photo.url.includes('picsum.photos'));
  const local = row.details === undefined ? readLocalExtras(row.id) : {};
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    projectName: row.project_name ?? '',
    objective: row.objective ?? undefined,
    scope: row.scope ?? undefined,
    address: row.address ?? '',
    commune: row.commune ?? '',
    region: row.region ?? '',
    utmX: row.utm_x ?? '',
    utmY: row.utm_y ?? '',
    client: row.client ?? '',
    clientRut: row.client_rut ?? '',
    installationType: row.installation_type ?? '',
    voltageLevel: row.voltage_level ?? local.voltageLevel ?? undefined,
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
    details: row.details ?? local.details ?? {},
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
  if (extendedColumnsAvailable) {
    if (r.voltageLevel !== undefined) row.voltage_level = r.voltageLevel || null;
    if (r.details !== undefined) row.details = r.details;
  }
  return row;
}

type WriteResult = PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;

/** Ejecuta la escritura y, si faltan las columnas nuevas, reintenta sin ellas. */
async function writeWithFallback(write: (row: Record<string, unknown>) => WriteResult, patch: Partial<Report>): Promise<ReportRow> {
  let { data, error } = await write(reportToRow(patch));
  if (error && extendedColumnsAvailable && isMissingColumnError(error)) {
    extendedColumnsAvailable = false;
    console.warn('[InfoElec] Faltan las columnas details/voltage_level en "reports". Aplica supabase/migrations/20261001_mejoras.sql; mientras tanto se guardan en este dispositivo.');
    ({ data, error } = await write(reportToRow(patch)));
  }
  if (error) throw error;
  const row = data as ReportRow;
  if (!extendedColumnsAvailable) writeLocalExtras(row.id, patch);
  return row;
}

export async function fetchReports(): Promise<Report[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data as ReportRow[]).map(rowToReport);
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
