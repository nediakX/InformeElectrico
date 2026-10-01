import { uid } from '../../lib/uid';
import { Instrument, ReportType, TestResult, TestType, WizardData } from '../../types';
import { TEST_CRITERIA } from '../../lib/electrical';
import { DEFAULT_INSTRUMENTS, DEFAULT_OBJECTIVES, DEFAULT_SCOPES, TEST_METHODS, TOTAL_STEPS_BY_TYPE } from './constants';

export const makeTest = (type: TestType, n = 1): TestResult => ({
  id: `t-${type}-${uid().slice(0, 6)}`,
  type,
  label: `${{ continuidad: 'Continuidad', aislacion: 'Aislación', tierra: 'Puesta a tierra', bucle: 'Bucle de falla', diferencial: 'Diferencial' }[type]}${n > 1 ? ` ${n}` : ''}`,
  value: '',
  unit: TEST_CRITERIA[type].unit,
  methodology: TEST_METHODS[type],
  status: 'pendiente',
  circuit: '',
});

export const DEFAULT_TESTS = (): TestResult[] => (['continuidad', 'aislacion', 'tierra', 'bucle', 'diferencial'] as TestType[]).map(t => makeTest(t));

export function defaultWizardData(profileInstruments: Instrument[]): WizardData {
  const instruments = profileInstruments.length ? profileInstruments.map(i => ({ ...i })) : DEFAULT_INSTRUMENTS;
  return {
    projectName: '', objective: '', scope: '',
    installationType: 'Casa habitación', voltageLevel: 'Baja tensión',
    client: '', clientRut: '', address: '', commune: '', region: 'Región Metropolitana', utmX: '', utmY: '',
    date: new Date().toISOString().slice(0, 10),
    norms: ['DS 8/2019', 'RIC N°18', 'RIC N°19'],
    instruments,
    plantPhotoUrl: '', observations: [], worksRealized: [], worksPending: [], worksTodo: [],
    schemaUrl: '', calcUrl: '', tests: DEFAULT_TESTS(), photos: [],
    details: { revisionNumber: '00', groundingMethod: 'Caída de potencial, configuración de tres electrodos' },
  };
}

/** Paso guardado en el dispositivo para retomar el borrador donde quedó. */
export function loadInitialStep(storageKey: string | null, reportType: ReportType): number {
  if (!storageKey) return 1;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return typeof saved.step === 'number' && saved.step >= 1 ? Math.min(saved.step, TOTAL_STEPS_BY_TYPE[reportType]) : 1;
  } catch {
    return 1;
  }
}

/** Combina valores por defecto, borrador local y datos del servidor (en ese orden de prioridad creciente). */
export function buildInitialData(storageKey: string | null, reportType: ReportType, profileInstruments: Instrument[], initialData?: Partial<WizardData>): WizardData {
  let localDraft: Partial<WizardData> = {};
  if (storageKey) {
    try { localDraft = JSON.parse(localStorage.getItem(storageKey) || '{}')?.data ?? {}; } catch { localDraft = {}; }
  }
  // Las claves con valor undefined (p. ej. instrumentos o ensayos vacíos) no deben pisar los valores por defecto.
  const defined = <T extends object>(obj: T | undefined): Partial<T> =>
    Object.fromEntries(Object.entries(obj ?? {}).filter(([, v]) => v !== undefined && v !== null)) as Partial<T>;
  const defaults = defaultWizardData(profileInstruments);
  const base = { ...defaults, ...defined(localDraft), ...defined(initialData) };
  const listOr = <T,>(list: T[] | undefined, fallback: T[]) => (Array.isArray(list) && list.length ? list : fallback);
  return {
    ...base,
    instruments: listOr(base.instruments, defaults.instruments),
    tests: listOr(base.tests, defaults.tests),
    norms: Array.isArray(base.norms) ? base.norms : defaults.norms,
    observations: base.observations ?? [],
    worksRealized: base.worksRealized ?? [],
    worksPending: base.worksPending ?? [],
    worksTodo: base.worksTodo ?? [],
    photos: base.photos ?? [],
    details: { ...defaults.details, ...localDraft.details, ...initialData?.details },
    objective: base.objective || DEFAULT_OBJECTIVES[reportType],
    scope: base.scope || DEFAULT_SCOPES[reportType],
  };
}
