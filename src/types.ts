export type ReportStatus = 'borrador' | 'revision' | 'finalizado' | 'exportado';
export type ReportType = 'verificacion' | 'inicial' | 'imagenes';
export type VoltageLevel = 'Baja tensión' | 'Media tensión' | 'Alta tensión';
export type LicenseClass = 'A' | 'B' | 'D';

export interface UserProfile {
  id: string;
  name: string;
  rut: string;
  licenseClass: LicenseClass;
  company: string;
  email: string;
  phone: string;
}

export interface Instrument {
  id: string;
  name: string;
  model: string;
  selected: boolean;
  calibrationDate: string;
  serialNumber?: string;
}

export type Severity = 'Alta' | 'Media' | 'Baja';

export interface BulletItem {
  id: string;
  text: string;
  group: string;
  /** Exigencia normativa incumplida (ej. "RIC N°10, 5.1"). */
  norm?: string;
  severity?: Severity;
}

export type PhaseType = 'mono' | 'tri';

/** Fila del cuadro de cargas. Los campos calculados se derivan en lib/electrical.ts. */
export interface LoadCircuit {
  id: string;
  name: string;
  powerW: string;
  powerFactor: string;
  phase: PhaseType;
  lengthM: string;
  /** Sección elegida por el instalador; si está vacía se usa la sugerida. */
  conductorMm2: string;
  /** Protección elegida (A); si está vacía se usa la sugerida. */
  protectionA: string;
}

/** Datos técnicos adicionales del informe (columna `details` jsonb). */
export interface ReportDetails {
  meterNumber?: string;
  distributorCompany?: string;
  supplyType?: string;
  installedPowerKw?: string;
  buildingDescription?: string;
  materialsPrincipales?: string;
  loadCircuits?: LoadCircuit[];
  groundingMethod?: string;
  groundingDistanceC?: string;
  groundingDistanceP?: string;
  groundingSoil?: string;
  conclusions?: string;
  recommendations?: string;
  reviewerName?: string;
  reviewerRole?: string;
  revisionNumber?: string;
  /** Firma de recepción conforme del cliente, tomada en el celular. */
  clientSignature?: SignatureData;
}

/** Firma manuscrita capturada en pantalla. */
export interface SignatureData {
  imageUrl: string;
  name: string;
  rut?: string;
  /** ISO 8601 */
  signedAt: string;
}

export type TestType = 'continuidad' | 'aislacion' | 'tierra' | 'bucle' | 'diferencial';

export interface TestResult {
  id: string;
  type: TestType;
  label: string;
  value: string;
  unit: string;
  methodology: string;
  status: 'cumple' | 'no_cumple' | 'pendiente';
  /** Circuito o tablero donde se midió (ej. "TDA 1 – C3 enchufes"). */
  circuit?: string;
}

export interface PhotoItem {
  id: string;
  url: string;
  caption: string;
  order: number;
}

export interface ExportRecord {
  version: string;
  format: 'pdf' | 'docx';
  date: string;
  filename: string;
}

export interface Report {
  id: string;
  type: ReportType;
  status: ReportStatus;
  projectName: string;
  objective?: string;
  scope?: string;
  address: string;
  commune: string;
  region: string;
  utmX: string;
  utmY: string;
  client: string;
  clientRut: string;
  installationType: string;
  voltageLevel?: VoltageLevel;
  date: string;
  norms: string[];
  instruments: Instrument[];
  observations: BulletItem[];
  worksRealized: BulletItem[];
  worksPending: BulletItem[];
  worksTodo: BulletItem[];
  tests: TestResult[];
  photos: PhotoItem[];
  plantPhotoUrl?: string;
  schemaUrl?: string;
  calcUrl?: string;
  coverPhotoUrl?: string;
  lastSaved: string;
  exportHistory: ExportRecord[];
  wizardStep: number;
  details: ReportDetails;
}

export interface WizardData {
  // Step 1
  projectName: string;
  objective: string;
  scope: string;
  installationType: string;
  voltageLevel: VoltageLevel;
  client: string;
  clientRut: string;
  address: string;
  commune: string;
  region: string;
  utmX: string;
  utmY: string;
  date: string;
  // Step 2
  norms: string[];
  instruments: Instrument[];
  // Step 3
  plantPhotoUrl: string;
  observations: BulletItem[];
  // Step 4
  worksRealized: BulletItem[];
  worksPending: BulletItem[];
  worksTodo: BulletItem[];
  // Step 5
  schemaUrl: string;
  calcUrl: string;
  // Step 6
  tests: TestResult[];
  // Step 7
  photos: PhotoItem[];
  // Datos técnicos adicionales repartidos en varios pasos
  details: ReportDetails;
}

// ─── Cotizaciones ───────────────────────────────────────────────────────────

export type QuoteCategory =
  | 'Materiales'
  | 'Equipos'
  | 'Artefactos'
  | 'Mano de obra'
  | 'Ingeniería'
  | 'Asesorías'
  | 'Herramientas'
  | 'Otros';

export interface QuoteLine {
  id: string;
  /** Sección o partida agrupadora (ej. "1.0 Tablero general"). */
  section: string;
  category: QuoteCategory;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  /** Plazo en días hábiles (texto libre, ej. "5"). */
  days: string;
}

export type QuoteStatus = 'borrador' | 'enviada' | 'aceptada' | 'rechazada';

export interface QuoteData {
  number: string;
  replaces: string;
  title: string;
  date: string;
  client: { name: string; rut: string; contact: string; email: string; phone: string; address: string };
  scope: string[];
  exclusions: string[];
  lines: QuoteLine[];
  params: {
    generalExpensesPct: number;
    contingencyPct: number;
    profitPct: number;
    ivaPct: number;
  };
  commercial: {
    currency: string;
    paymentTerms: string;
    validity: string;
    deliveryTerm: string;
    bankInfo: string;
  };
  notes: string;
  /** Aceptación firmada por el cliente. */
  acceptance?: SignatureData;
}

/** Plantilla reutilizable de cotización (partidas, alcances y condiciones). */
export interface QuoteTemplate {
  id: string;
  name: string;
  description: string;
  lines: Omit<QuoteLine, 'id'>[];
  scope: string[];
  exclusions: string[];
  /** true = incluida en la app (no se puede borrar). */
  builtIn?: boolean;
}

/** Registro de un documento enviado por correo desde la app. */
export interface DocumentSend {
  id: string;
  kind: 'informe' | 'cotizacion';
  reportId: string | null;
  quoteId: string | null;
  recipients: string[];
  subject: string;
  filename: string;
  sentAt: string;
}

export interface Quote {
  id: string;
  reportId: string;
  status: QuoteStatus;
  data: QuoteData;
  total: number;
  updatedAt: string;
}
