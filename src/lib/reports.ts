import { supabase } from './supabase';
import { BulletItem, ExportRecord, Instrument, PhotoItem, Report, ReportStatus, ReportType, TestResult } from '../types';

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
}

export function rowToReport(row: ReportRow): Report {
  const photos = (row.photos ?? []).filter(photo => !photo.url.includes('picsum.photos'));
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
  const { data, error } = await supabase
    .from('reports')
    .insert({ user_id: userId, ...reportToRow(report) })
    .select('*')
    .single();
  if (error) throw error;
  return rowToReport(data as ReportRow);
}

export async function updateReport(id: string, patch: Partial<Report>): Promise<Report> {
  const { data, error } = await supabase
    .from('reports')
    .update(reportToRow(patch))
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return rowToReport(data as ReportRow);
}

export async function deleteReport(id: string): Promise<void> {
  const { error } = await supabase.from('reports').delete().eq('id', id);
  if (error) throw error;
}

export async function duplicateReport(userId: string, source: Report): Promise<Report> {
  return createReport(userId, {
    ...source,
    projectName: `${source.projectName} (copia)`,
    status: 'borrador',
    exportHistory: [],
  });
}