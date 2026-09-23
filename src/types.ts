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
}

export interface BulletItem {
  id: string;
  text: string;
  group: string;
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
}
