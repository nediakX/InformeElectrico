import { uid } from '../lib/uid';
import { useState, useEffect, useRef, useCallback } from 'react';
import { ReportType, WizardData, Instrument, TestResult, PhotoItem, VoltageLevel, UserProfile, ReportDetails, LoadCircuit, TestType } from '../types';
import { WizardProgress, AutoSaveIndicator, BulletEditor, PhotoCard, TestResultRow, SaveState } from '../components/SharedComponents';
import { CHILE_REGIONS, COMMUNES_BY_REGION } from '../data/chileLocations';
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';
import { persistImage } from '../lib/storage';
import { formatRut, isValidRut } from '../lib/security';
import {
  BREAKER_SIZES, CONDUCTOR_AMPACITY, DEFAULT_LOAD_CIRCUITS, MAX_VOLTAGE_DROP_PCT, OBSERVATION_CATALOG, OBSERVATION_GROUPS,
  TEST_CRITERIA, correctiveWorkFor, evaluateCircuit, formatMm2, generateConclusions, newBulletId, newLoadCircuit, summarizeLoads,
} from '../lib/electrical';

interface Props {
  reportType: ReportType;
  user: UserProfile;
  initialData?: Partial<WizardData>;
  profileInstruments: Instrument[];
  offlineDraftKey?: string;
  onSaveDraft: (data: WizardData, step: number) => Promise<boolean>;
  onFinish: (data: WizardData) => void;
  onBack: () => void;
}

const DEFAULT_INSTRUMENTS: Instrument[] = [
  { id: 'i1', name: 'Comprobador multifunción', model: 'Metrel MI 3102H', selected: true, calibrationDate: '' },
  { id: 'i2', name: 'Medidor de resistencia de aislación', model: 'Fluke 1507', selected: true, calibrationDate: '' },
  { id: 'i3', name: 'Telurímetro', model: 'Fluke 1625-2', selected: true, calibrationDate: '' },
  { id: 'i4', name: 'Luxómetro', model: '', selected: false, calibrationDate: '' },
  { id: 'i5', name: 'Pinza amperimétrica', model: 'Fluke 376', selected: false, calibrationDate: '' },
  { id: 'i6', name: 'Multímetro', model: 'Fluke 87V', selected: false, calibrationDate: '' },
];

const ALL_NORMS = [
  ...Array.from({ length: 19 }, (_, index) => `RIC N°${index + 1}`),
  'DS 8/2019', 'NCh Elec 4/2003', 'NCh 1552', 'Código Eléctrico',
];
const RIC_NORMS = ALL_NORMS.filter(norm => norm.startsWith('RIC'));
const COMPLEMENTARY_NORMS = ALL_NORMS.filter(norm => !norm.startsWith('RIC'));
const RECOMMENDED_NORMS: Record<ReportType, string[]> = {
  verificacion: ['DS 8/2019', 'RIC N°18', 'RIC N°19'],
  inicial: ['DS 8/2019', 'RIC N°1', 'RIC N°2', 'RIC N°3', 'RIC N°4', 'RIC N°5', 'RIC N°6', 'RIC N°10'],
  imagenes: ['DS 8/2019'],
};
const VOLTAGE_LEVELS: VoltageLevel[] = ['Baja tensión', 'Media tensión', 'Alta tensión'];
const INSTALLATION_TYPES = ['Casa habitación', 'Edificio residencial', 'Edificio de oficinas', 'Local comercial', 'Industrial', 'Centro de salud', 'Establecimiento educacional', 'Bodega', 'Otro'];
const SUPPLY_TYPES = ['Monofásico 220 V', 'Trifásico 380 V', 'Monofásico aéreo', 'Monofásico subterráneo', 'Trifásico aéreo', 'Trifásico subterráneo'];
const WORK_GROUPS = ['Empalme', 'Alimentador y subalimentador', 'Tableros', 'Circuitos', 'Protecciones', 'Puesta a tierra', 'Emergencia'];

const WORKS_SUGGESTIONS = [
  'Diseño e instalación de tablero general con protecciones termomagnéticas y diferenciales.',
  'Cambio de alimentadores desde empalme a TG por conductor de sección según cálculo.',
  'Instalación de sistema de puesta a tierra con electrodo certificado.',
  'Instalación de interruptor diferencial de 30 mA en circuitos de enchufes y alumbrado.',
  'Equilibrio de cargas y corrección del valor de protecciones.',
  'Instalación de terminales de conexión (ferrules) y rotulación de tableros.',
  'Separación de circuitos de alumbrado, enchufes, cocina y baño.',
  'Pruebas y ensayos de continuidad, aislación, puesta a tierra y diferenciales.',
  'Confección de esquema unilineal y cuadro de cargas actualizados.',
  'Tramitación de declaración TE1 ante SEC.',
];

const PHOTO_CAPTIONS = [
  'FACHADA PRINCIPAL', 'EMPALME Y EQUIPO DE MEDIDA', 'TABLERO GENERAL', 'TABLERO DE DISTRIBUCIÓN', 'INTERIOR DE TABLERO / CONEXIONES',
  'SISTEMA DE PUESTA A TIERRA EN CÁMARA DE REGISTRO', 'MEDICIÓN DE PUESTA A TIERRA', 'MEDICIÓN DE AISLACIÓN', 'ENSAYO DE DIFERENCIAL',
  'CANALIZACIONES', 'ROTULACIÓN DE CIRCUITOS', 'ILUMINACIÓN DE EMERGENCIA',
];

const TEST_METHODS: Record<TestType, string> = {
  continuidad: 'Ensayo con fuente de 4 V a 24 V en vacío, intensidad mínima 0,2 A, sobre conductores de protección y equipotenciales.',
  aislacion: 'Medición entre fases, fase-neutro, fase-tierra y neutro-tierra con tensión de ensayo de 500 V c.c. (RIC N°19).',
  tierra: 'Método de caída de potencial con configuración de tres electrodos (electrodo P al 62 % de la distancia C).',
  bucle: 'Medición de impedancia del bucle de falla para verificar la desconexión automática de la alimentación (RIC N°05).',
  diferencial: 'Ensayo de disparo de protectores diferenciales a IΔn = 30 mA, tiempo máximo 300 ms.',
};

const makeTest = (type: TestType, n = 1): TestResult => ({
  id: `t-${type}-${uid().slice(0, 6)}`,
  type,
  label: `${{ continuidad: 'Continuidad', aislacion: 'Aislación', tierra: 'Puesta a tierra', bucle: 'Bucle de falla', diferencial: 'Diferencial' }[type]}${n > 1 ? ` ${n}` : ''}`,
  value: '',
  unit: TEST_CRITERIA[type].unit,
  methodology: TEST_METHODS[type],
  status: 'pendiente',
  circuit: '',
});

const DEFAULT_TESTS = (): TestResult[] => (['continuidad', 'aislacion', 'tierra', 'bucle', 'diferencial'] as TestType[]).map(t => makeTest(t));

function defaultWizardData(profileInstruments: Instrument[]): WizardData {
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

const TOTAL_STEPS_BY_TYPE: Record<ReportType, number> = { verificacion: 8, inicial: 7, imagenes: 3 };

const STEP_TITLES: Record<ReportType, string[]> = {
  verificacion: ['Datos generales', 'Normas e instrumentos', 'Inspección inicial', 'Trabajos', 'Cuadro de cargas', 'Pruebas y ensayos', 'Informe fotográfico', 'Revisión final'],
  inicial: ['Datos generales', 'Normas e instrumentos', 'Observaciones', 'Trabajos pendientes', 'Cuadro de cargas', 'Informe fotográfico', 'Revisión final'],
  imagenes: ['Datos generales', 'Informe fotográfico', 'Revisión final'],
};

const DEFAULT_OBJECTIVES: Record<ReportType, string> = {
  verificacion: 'Verificar el estado de la instalación eléctrica existente, dejar constancia de los trabajos ejecutados y de los ensayos realizados conforme a la normativa vigente de la SEC.',
  inicial: 'Documentar el levantamiento inicial de la instalación eléctrica, identificar las desviaciones respecto de la normativa vigente y definir los trabajos necesarios para su normalización.',
  imagenes: 'Registrar mediante fotografías el estado y las condiciones visibles de la instalación eléctrica.',
};

const DEFAULT_SCOPES: Record<ReportType, string> = {
  verificacion: 'Comprende la inspección visual, revisión de tableros y circuitos accesibles, registro fotográfico y pruebas indicadas en este informe. Se excluyen elementos que no pudieron ser inspeccionados.',
  inicial: 'Comprende el levantamiento de los antecedentes generales, normativa aplicable, observaciones visibles, trabajos pendientes y registro fotográfico de la instalación.',
  imagenes: 'Comprende únicamente el registro fotográfico y la descripción de los elementos visibles incluidos en este informe.',
};

type Update = (p: Partial<WizardData>) => void;
type UpdateDetails = (p: Partial<ReportDetails>) => void;

export default function WizardView({ reportType, user, initialData, profileInstruments, offlineDraftKey, onSaveDraft, onFinish, onBack }: Props) {
  const storageKey = offlineDraftKey ? `infoelec-wizard-${offlineDraftKey}` : null;
  const [step, setStep] = useState<number>(() => {
    const fromServer = initialData ? 1 : 1;
    if (!storageKey) return fromServer;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return typeof saved.step === 'number' && saved.step >= 1 ? Math.min(saved.step, TOTAL_STEPS_BY_TYPE[reportType]) : fromServer;
    } catch {
      return fromServer;
    }
  });
  const [data, setData] = useState<WizardData>(() => {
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
  });
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const savedAtRef = useRef<number>(Date.now());
  const [elapsedLabel, setElapsedLabel] = useState('hace un momento');
  const dirtyRef = useRef(false);
  const latest = useRef({ data, step });
  latest.current = { data, step };
  const totalSteps = TOTAL_STEPS_BY_TYPE[reportType];
  const stepTitles = STEP_TITLES[reportType];

  // Copia local inmediata (sirve sin conexión).
  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ data, step, savedAt: Date.now() }));
    } catch {
      // Cuota llena (por ejemplo, muchas fotos guardadas localmente): queda el guardado en la nube.
    }
  }, [data, step, storageKey]);

  const saveNow = useCallback(async () => {
    if (!navigator.onLine) { setSaveState('offline'); return; }
    setSaveState('saving');
    dirtyRef.current = false;
    const ok = await onSaveDraft(latest.current.data, latest.current.step);
    setSaveState(ok ? 'saved' : 'error');
    if (ok) { savedAtRef.current = Date.now(); setElapsedLabel('hace un momento'); }
    else dirtyRef.current = true;
  }, [onSaveDraft]);

  // Autoguardado en la nube 2,5 s después del último cambio.
  // Se compara contra el último estado guardado (no basta con "primer render":
  // en StrictMode los efectos corren dos veces y se crearía un borrador vacío).
  const lastSavedJson = useRef(JSON.stringify(data));
  useEffect(() => {
    const json = JSON.stringify(data);
    if (json === lastSavedJson.current) return;
    lastSavedJson.current = json;
    dirtyRef.current = true;
    const timer = setTimeout(() => void saveNow(), 2500);
    return () => clearTimeout(timer);
  }, [data, saveNow]);

  useEffect(() => {
    const tick = setInterval(() => {
      const secs = Math.floor((Date.now() - savedAtRef.current) / 1000);
      setElapsedLabel(secs < 10 ? 'hace un momento' : secs < 60 ? `hace ${secs} s` : `hace ${Math.floor(secs / 60)} min`);
      if (dirtyRef.current && navigator.onLine) void saveNow(); // reintento tras error
    }, 15000);
    const handleOnline = () => { setIsOffline(false); void saveNow(); };
    const handleOffline = () => { setIsOffline(true); setSaveState('offline'); };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => { if (dirtyRef.current) e.preventDefault(); };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      clearInterval(tick);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [saveNow]);

  const update: Update = useCallback(patch => setData(d => ({ ...d, ...patch })), []);
  const updateDetails: UpdateDetails = useCallback(patch => setData(d => ({ ...d, details: { ...d.details, ...patch } })), []);

  const goTo = (target: number) => {
    if (dirtyRef.current) void saveNow();
    setStep(Math.min(Math.max(1, target), totalSteps));
    window.scrollTo(0, 0);
  };

  const goNext = () => {
    if (step === 1 && !data.projectName.trim()) {
      alertField('El nombre del proyecto es obligatorio.');
      return;
    }
    if (step < totalSteps) goTo(step + 1);
    else onFinish(data);
  };

  const goPrev = () => (step > 1 ? goTo(step - 1) : onBack());

  const getStepContent = () => {
    const common = { data, update, updateDetails };
    if (reportType === 'imagenes') {
      if (step === 1) return <Step1General {...common} reportType={reportType} offline={isOffline} />;
      if (step === 2) return <StepPhotos {...common} userId={user.id} />;
      return <StepReview {...common} reportType={reportType} user={user} onGoToStep={goTo} stepTitles={stepTitles} />;
    }
    const map: Record<string, React.ReactNode> = {
      'Datos generales': <Step1General {...common} reportType={reportType} offline={isOffline} />,
      'Normas e instrumentos': <Step2Norms {...common} reportType={reportType} />,
      'Inspección inicial': <Step3Inspection {...common} userId={user.id} reportType={reportType} />,
      'Observaciones': <Step3Inspection {...common} userId={user.id} reportType={reportType} />,
      'Trabajos': <Step4Works {...common} initialTab="realized" />,
      'Trabajos pendientes': <Step4Works {...common} initialTab="todo" />,
      'Cuadro de cargas': <Step5Loads {...common} userId={user.id} />,
      'Pruebas y ensayos': <Step6Tests {...common} />,
      'Informe fotográfico': <StepPhotos {...common} userId={user.id} />,
      'Revisión final': <StepReview {...common} reportType={reportType} user={user} onGoToStep={goTo} stepTitles={stepTitles} />,
    };
    return map[stepTitles[step - 1]] ?? null;
  };

  const isLastStep = step === totalSteps;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <header className="bg-primary text-white sticky top-0 z-[1001] shadow-md">
        <div className="max-w-3xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between mb-2.5">
            <button onClick={goPrev} className="flex items-center gap-1.5 text-primary-surface/70 hover:text-white text-sm transition-colors">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
              </svg>
              {step === 1 ? 'Salir' : 'Anterior'}
            </button>
            <div className="flex items-center gap-2">
              {isOffline && (
                <div className="flex items-center gap-1 text-xs bg-warning/20 text-warning px-2 py-0.5 rounded-full border border-warning/30">Sin conexión</div>
              )}
              <AutoSaveIndicator elapsed={elapsedLabel} state={saveState} />
            </div>
          </div>
          <WizardProgress current={step} total={totalSteps} stepNames={stepTitles} onJump={goTo} />
        </div>
      </header>

      <main className="flex-1 max-w-3xl mx-auto w-full px-4 py-6 pb-28">{getStepContent()}</main>

      <div className="z-[1000] sticky bottom-0 bg-white border-t border-slate-200 shadow-lg">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            onClick={async () => { if (dirtyRef.current) await saveNow(); onBack(); }}
            className="px-4 py-2.5 text-sm text-slate-500 hover:text-primary border border-slate-200 rounded-xl font-medium transition-colors"
          >
            Guardar y salir
          </button>
          <div className="flex gap-2">
            {step > 1 && (
              <button onClick={goPrev} className="hidden sm:block px-4 py-2.5 text-sm text-primary bg-primary-surface hover:bg-primary-surface/70 rounded-xl font-semibold transition-colors">Anterior</button>
            )}
            <button onClick={goNext} className="px-5 py-2.5 text-sm bg-primary hover:bg-primary-light text-white rounded-xl font-semibold transition-colors flex items-center gap-2">
              {isLastStep ? 'Finalizar informe' : 'Siguiente'}
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                {isLastStep ? <polyline points="20 6 9 17 4 12"/> : <><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></>}
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function alertField(message: string) {
  const el = document.querySelector<HTMLInputElement>('[data-required="true"]');
  el?.focus();
  el?.setAttribute('aria-invalid', 'true');
  window.dispatchEvent(new CustomEvent('infoelec-field-error', { detail: message }));
}

// ─── Paso 1: Datos generales ────────────────────────────────────────────────

function Step1General({ data, update, updateDetails, reportType, offline }: { data: WizardData; update: Update; updateDetails: UpdateDetails; reportType: ReportType; offline: boolean }) {
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [nameError, setNameError] = useState('');
  const selectedPoint = data.utmX && data.utmY ? [Number(data.utmY), Number(data.utmX)] as LatLngExpression : null;
  const rutInvalid = data.clientRut.trim().length > 3 && !isValidRut(data.clientRut);

  useEffect(() => {
    const handler = (e: Event) => setNameError((e as CustomEvent<string>).detail);
    window.addEventListener('infoelec-field-error', handler);
    return () => window.removeEventListener('infoelec-field-error', handler);
  }, []);

  const useGPS = () => {
    if (!navigator.geolocation) { setLocationMessage('Este dispositivo no permite obtener la ubicación.'); return; }
    setLocationLoading(true);
    setLocationMessage('Buscando tu ubicación...');
    navigator.geolocation.getCurrentPosition(
      pos => {
        update({ utmX: pos.coords.longitude.toFixed(6), utmY: pos.coords.latitude.toFixed(6) });
        setLocationLoading(false);
        setLocationMessage(`Ubicación guardada (precisión ±${Math.round(pos.coords.accuracy)} m).`);
      },
      error => {
        setLocationLoading(false);
        setLocationMessage(error.code === error.PERMISSION_DENIED ? 'Permiso de ubicación denegado. Puedes seleccionar el punto en el mapa.' : 'No se pudo obtener la ubicación. Puedes seleccionar el punto en el mapa.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="📋" title="Datos generales" subtitle="Información principal del proyecto y ubicación" />

      <Card>
        <FieldGroup label="Nombre del proyecto *">
          <input
            value={data.projectName}
            onChange={e => { update({ projectName: e.target.value }); setNameError(''); }}
            data-required="true"
            aria-invalid={Boolean(nameError)}
            maxLength={160}
            placeholder="Ej: Casa habitación Brasil 404 — Verificación eléctrica"
            className={`${inputClass} ${nameError ? 'border-danger' : ''}`}
          />
          {nameError && <p className="mt-1 text-xs text-danger">{nameError}</p>}
        </FieldGroup>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FieldGroup label="Objetivo del informe">
            <textarea value={data.objective} onChange={e => update({ objective: e.target.value })} className={`${inputClass} min-h-28 resize-y`} />
          </FieldGroup>
          <FieldGroup label="Alcance del informe">
            <textarea value={data.scope} onChange={e => update({ scope: e.target.value })} className={`${inputClass} min-h-28 resize-y`} />
          </FieldGroup>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
          <FieldGroup label="Tipo de instalación">
            <select value={data.installationType} onChange={e => update({ installationType: e.target.value })} className={inputClass}>
              {INSTALLATION_TYPES.map(o => <option key={o}>{o}</option>)}
            </select>
          </FieldGroup>
          <FieldGroup label="Nivel de tensión">
            <select value={data.voltageLevel} onChange={e => update({ voltageLevel: e.target.value as VoltageLevel })} className={inputClass}>
              {VOLTAGE_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}
            </select>
          </FieldGroup>
          <FieldGroup label="Fecha de inspección">
            <input type="date" value={data.date} onChange={e => update({ date: e.target.value })} className={inputClass} />
          </FieldGroup>
        </div>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Cliente</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldGroup label="Nombre o razón social">
            <input value={data.client} onChange={e => update({ client: e.target.value })} maxLength={160} placeholder="Empresa o persona" className={inputClass} />
          </FieldGroup>
          <FieldGroup label="RUT cliente">
            <input
              value={data.clientRut}
              onChange={e => update({ clientRut: e.target.value })}
              onBlur={() => data.clientRut && update({ clientRut: formatRut(data.clientRut) })}
              placeholder="76.123.456-7"
              maxLength={12}
              aria-invalid={rutInvalid}
              className={`${inputClass} ${rutInvalid ? 'border-warning' : ''}`}
            />
            {rutInvalid && <p className="mt-1 text-xs text-warning">El dígito verificador no coincide. Revisa el RUT.</p>}
          </FieldGroup>
        </div>
      </Card>

      {reportType !== 'imagenes' && (
        <Card>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Empalme y suministro</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldGroup label="N° de empalme / cliente distribuidora">
              <input value={data.details.meterNumber ?? ''} onChange={e => updateDetails({ meterNumber: e.target.value })} className={inputClass} />
            </FieldGroup>
            <FieldGroup label="Empresa distribuidora">
              <input value={data.details.distributorCompany ?? ''} onChange={e => updateDetails({ distributorCompany: e.target.value })} list="distribuidoras" placeholder="Ej. CGE, Enel, Chilquinta" className={inputClass} />
              <datalist id="distribuidoras">{['CGE', 'Enel Distribución', 'Chilquinta', 'Frontel', 'Saesa', 'Edelmag', 'Litoral'].map(d => <option key={d} value={d} />)}</datalist>
            </FieldGroup>
            <FieldGroup label="Tipo de empalme">
              <input value={data.details.supplyType ?? ''} onChange={e => updateDetails({ supplyType: e.target.value })} list="tipos-empalme" placeholder="Ej. Monofásico 220 V – 25 A" className={inputClass} />
              <datalist id="tipos-empalme">{SUPPLY_TYPES.map(d => <option key={d} value={d} />)}</datalist>
            </FieldGroup>
            <FieldGroup label="Potencia instalada (kW)">
              <input value={data.details.installedPowerKw ?? ''} onChange={e => updateDetails({ installedPowerKw: e.target.value })} inputMode="decimal" placeholder="Se calcula del cuadro de cargas si lo dejas vacío" className={inputClass} />
            </FieldGroup>
          </div>
        </Card>
      )}

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Ubicación</p>
        <div className="space-y-4">
          <FieldGroup label="Dirección">
            <input value={data.address} onChange={e => update({ address: e.target.value })} placeholder="Calle, número, depto." className={inputClass} />
          </FieldGroup>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FieldGroup label="Región">
              <select value={data.region} onChange={e => update({ region: e.target.value, commune: '' })} className={inputClass}>
                {CHILE_REGIONS.map(r => <option key={r}>{r}</option>)}
              </select>
            </FieldGroup>
            <FieldGroup label="Comuna">
              <select value={data.commune} onChange={e => update({ commune: e.target.value })} className={inputClass}>
                <option value="">Selecciona una comuna</option>
                {data.commune && !COMMUNES_BY_REGION[data.region]?.includes(data.commune) && <option value={data.commune}>{data.commune}</option>}
                {(COMMUNES_BY_REGION[data.region] ?? []).map(commune => <option key={commune} value={commune}>{commune}</option>)}
              </select>
            </FieldGroup>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Ubicación en el mapa</label>
              <button type="button" onClick={useGPS} disabled={locationLoading} className="flex items-center gap-1 text-xs text-primary hover:text-primary-light font-semibold">
                {locationLoading ? 'Buscando ubicación...' : '📍 Usar mi ubicación actual'}
              </button>
            </div>
            <div className="relative z-0 h-52 overflow-hidden rounded-xl border border-slate-200">
              <MapContainer center={selectedPoint ?? [-33.45, -70.66]} zoom={selectedPoint ? 15 : 6} minZoom={4} maxZoom={18} scrollWheelZoom className="h-full w-full">
                <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <MapLocationCenter region={data.region} commune={data.commune} />
                <MapClickHandler onSelect={(lat, lng) => update({ utmX: lng.toFixed(6), utmY: lat.toFixed(6) })} />
                <MapCenter point={selectedPoint} />
                {selectedPoint && <CircleMarker center={selectedPoint} radius={9} pathOptions={{ color: '#0C2D4E', fillColor: '#F59E0B', fillOpacity: 1 }} />}
              </MapContainer>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Haz clic en el mapa para marcar el punto (WGS84).
              {selectedPoint && <span className="ml-1 font-mono text-slate-500">{data.utmY}, {data.utmX}</span>}
            </p>
            {locationMessage && <p className="mt-1 text-xs text-primary">{locationMessage}</p>}
            {offline && <p className="mt-1 text-xs text-warning">Sin conexión: el avance se guarda en este dispositivo y se sincroniza al volver la señal.</p>}
          </div>
        </div>
      </Card>
    </div>
  );
}

function MapClickHandler({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  useMapEvents({ click: event => onSelect(event.latlng.lat, event.latlng.lng) });
  return null;
}

function MapCenter({ point }: { point: LatLngExpression | null }) {
  const map = useMap();
  const key = point ? JSON.stringify(point) : '';
  useEffect(() => {
    if (point) map.flyTo(point, Math.max(map.getZoom(), 15), { duration: 0.6 });
  }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function MapLocationCenter({ region, commune }: { region: string; commune: string }) {
  const map = useMap();
  useEffect(() => {
    if (!commune || !navigator.onLine) return;
    const controller = new AbortController();
    const query = encodeURIComponent(`${commune}, ${region}, Chile`);
    fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=cl&q=${query}`, { headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(response => response.json())
      .then(results => { const place = results[0]; if (place) map.flyTo([Number(place.lat), Number(place.lon)], 12, { duration: 0.8 }); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [commune, region, map]);
  return null;
}

// ─── Paso 2: Normas e instrumentos ──────────────────────────────────────────

function calibrationStatus(date: string): 'ok' | 'soon' | 'expired' | 'none' {
  if (!date) return 'none';
  const age = Date.now() - new Date(date).getTime();
  const year = 365 * 24 * 3600 * 1000;
  return age > year ? 'expired' : age > year * 0.75 ? 'soon' : 'ok';
}

function Step2Norms({ data, update, reportType }: { data: WizardData; update: Update; reportType: ReportType }) {
  const toggleNorm = (norm: string) => update({ norms: data.norms.includes(norm) ? data.norms.filter(n => n !== norm) : [...data.norms, norm] });
  const allRicSelected = RIC_NORMS.every(norm => data.norms.includes(norm));
  const selectedInstrumentCount = data.instruments.filter(i => i.selected).length;
  const patchInstrument = (id: string, patch: Partial<Instrument>) => update({ instruments: data.instruments.map(i => (i.id === id ? { ...i, ...patch } : i)) });

  return (
    <div className="space-y-6">
      <SectionHeader icon="📐" title="Normas e instrumentos" subtitle="Normativa aplicable y equipos de medición utilizados" />

      <Card>
        <div className="mb-4 flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Normativa aplicable</p>
            <p className="mt-1 text-xs text-slate-400">Selecciona solo las normas utilizadas para este informe.</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => update({ norms: allRicSelected ? data.norms.filter(n => !RIC_NORMS.includes(n)) : Array.from(new Set([...data.norms, ...RIC_NORMS])) })} className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary hover:border-primary/40">
              {allRicSelected ? 'Quitar RIC 1-19' : 'Seleccionar RIC 1-19'}
            </button>
            <button type="button" onClick={() => update({ norms: Array.from(new Set([...data.norms, ...RECOMMENDED_NORMS[reportType]])) })} className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary hover:border-primary/40">
              Usar recomendadas
            </button>
            <button type="button" onClick={() => update({ norms: [] })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700">Limpiar</button>
          </div>
        </div>
        <NormGroup title="Pliegos técnicos RIC" norms={RIC_NORMS} selected={data.norms} onToggle={toggleNorm} />
        <NormGroup title="Normas complementarias" norms={COMPLEMENTARY_NORMS} selected={data.norms} onToggle={toggleNorm} />
        <p className="mt-3 pt-3 border-t border-slate-100 text-xs font-medium text-slate-500">{data.norms.length} norma(s) seleccionada(s). Las observaciones del paso siguiente agregan su RIC automáticamente.</p>
      </Card>

      <Card>
        <div className="mb-4 flex items-start justify-between border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Instrumentos de medición</p>
            <p className="mt-1 text-xs text-slate-400">Se cargan desde Mi perfil. Marca los usados y verifica su calibración.</p>
          </div>
          <span className="rounded-full bg-primary-surface px-2.5 py-1 text-xs font-bold text-primary">{selectedInstrumentCount} seleccionado(s)</span>
        </div>
        <div className="space-y-3">
          {data.instruments.map(inst => {
            const calib = calibrationStatus(inst.calibrationDate);
            return (
              <div key={inst.id} className={`rounded-xl border p-3.5 transition-all ${inst.selected ? 'border-primary/30 bg-primary-surface/50' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" checked={inst.selected} onChange={() => patchInstrument(inst.id, { selected: !inst.selected })} aria-label={`Usar ${inst.name}`} className="mt-1 h-4 w-4 accent-[#0C2D4E]" />
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-semibold ${inst.selected ? 'text-primary' : 'text-slate-500'}`}>{inst.name}</p>
                    {inst.selected ? (
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input value={inst.model} onChange={e => patchInstrument(inst.id, { model: e.target.value })} placeholder="Marca / modelo" aria-label="Marca y modelo" className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-primary/40" />
                        <input value={inst.serialNumber ?? ''} onChange={e => patchInstrument(inst.id, { serialNumber: e.target.value })} placeholder="N° de serie" aria-label="Número de serie" className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-mono outline-none focus:border-primary/40" />
                        <input type="date" value={inst.calibrationDate} onChange={e => patchInstrument(inst.id, { calibrationDate: e.target.value })} aria-label="Fecha de calibración" className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-primary/40" />
                      </div>
                    ) : <p className="text-xs text-slate-400 font-mono">{inst.model}</p>}
                    {inst.selected && calib === 'expired' && <p className="mt-1.5 text-xs font-semibold text-danger">⚠ Calibración vencida (más de 12 meses).</p>}
                    {inst.selected && calib === 'soon' && <p className="mt-1.5 text-xs font-semibold text-warning">Calibración por vencer en los próximos 3 meses.</p>}
                    {inst.selected && calib === 'none' && <p className="mt-1.5 text-xs text-slate-400">Sin fecha de calibración registrada.</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <button type="button" onClick={() => update({ instruments: [...data.instruments, { id: `inst-${uid().slice(0, 6)}`, name: 'Otro instrumento', model: '', selected: true, calibrationDate: '' }] })} className="mt-3 text-xs font-semibold text-primary hover:text-primary-light">
          + Agregar instrumento para este informe
        </button>
      </Card>
    </div>
  );
}

function NormGroup({ title, norms, selected, onToggle }: { title: string; norms: string[]; selected: string[]; onToggle: (norm: string) => void }) {
  return (
    <div className="mb-4 last:mb-0">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</p>
      <div className="flex flex-wrap gap-2">
        {norms.map(norm => {
          const isSelected = selected.includes(norm);
          return (
            <button key={norm} type="button" onClick={() => onToggle(norm)} aria-pressed={isSelected} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${isSelected ? 'border-primary bg-primary text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-primary/40 hover:text-primary'}`}>
              {isSelected && <span className="mr-1">✓</span>}{norm}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Paso 3: Inspección / observaciones ─────────────────────────────────────

/** Normaliza "RIC N°02, 7.2" → "RIC N°2" para sumarlo a la normativa. */
function ricFromNorm(norm?: string): string | null {
  const match = /RIC\s*N°?\s*0?(\d{1,2})/i.exec(norm ?? '');
  return match ? `RIC N°${Number(match[1])}` : null;
}

function Step3Inspection({ data, update, updateDetails, userId, reportType }: { data: WizardData; update: Update; updateDetails: UpdateDetails; userId: string; reportType: ReportType }) {
  const high = data.observations.filter(o => o.severity === 'Alta').length;
  const medium = data.observations.filter(o => o.severity === 'Media').length;
  const low = data.observations.filter(o => o.severity === 'Baja').length;

  const setObservations = (observations: WizardData['observations']) => {
    const rics = observations.map(o => ricFromNorm(o.norm)).filter((r): r is string => Boolean(r));
    update({ observations, norms: Array.from(new Set([...data.norms, ...rics])) });
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="🔍" title={reportType === 'inicial' ? 'Observaciones encontradas' : 'Inspección inicial'} subtitle="Descripción, planta y hallazgos con su norma y criticidad" />

      <Card>
        <FieldGroup label="Descripción del inmueble y de la instalación existente">
          <textarea value={data.details.buildingDescription ?? ''} onChange={e => updateDetails({ buildingDescription: e.target.value })} placeholder="Ej. Inmueble de 2 pisos; empalme monofásico en fachada; tablero general en cocina y 2 tableros de distribución por habitación." className={`${inputClass} min-h-24 resize-y`} />
        </FieldGroup>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Planta o imagen de emplazamiento</p>
        <UploadZone userId={userId} folder="planos" url={data.plantPhotoUrl} onUpload={url => update({ plantPhotoUrl: url })} onClear={() => update({ plantPhotoUrl: '' })} label="Subir planta o croquis" hint="Foto, captura o imagen exportada de AutoCAD" />
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Hallazgos</p>
            <p className="text-xs text-slate-400">Elige del catálogo (trae norma y criticidad) o escribe los tuyos.</p>
          </div>
          {data.observations.length > 0 && (
            <div className="flex gap-1.5 text-[11px] font-bold">
              <span className="rounded bg-danger-surface px-2 py-0.5 text-danger">{high} alta</span>
              <span className="rounded bg-warning-surface px-2 py-0.5 text-warning">{medium} media</span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-500">{low} baja</span>
            </div>
          )}
        </div>
        <BulletEditor items={data.observations} onChange={setObservations} placeholder="Agregar observación..." catalog={OBSERVATION_CATALOG} groups={OBSERVATION_GROUPS} showMeta />
      </Card>
    </div>
  );
}

// ─── Paso 4: Trabajos ───────────────────────────────────────────────────────

function Step4Works({ data, update, updateDetails, initialTab }: { data: WizardData; update: Update; updateDetails: UpdateDetails; initialTab: 'realized' | 'pending' | 'todo' }) {
  const [activeTab, setActiveTab] = useState<'realized' | 'pending' | 'todo'>(initialTab);
  const tabs = [
    { key: 'realized' as const, label: 'Realizados', items: data.worksRealized, field: 'worksRealized' as const },
    { key: 'todo' as const, label: 'A realizar', items: data.worksTodo, field: 'worksTodo' as const },
    { key: 'pending' as const, label: 'Pendientes', items: data.worksPending, field: 'worksPending' as const },
  ];
  const active = tabs.find(t => t.key === activeTab)!;
  const all = [...data.worksRealized, ...data.worksTodo, ...data.worksPending].map(w => w.text);
  const missing = data.observations.filter(o => !all.includes(correctiveWorkFor(o)));

  const generate = () => {
    const generated = missing.map(o => ({ id: newBulletId(), text: correctiveWorkFor(o), group: o.group }));
    update({ [active.field]: [...active.items, ...generated] } as Partial<WizardData>);
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="🔧" title="Trabajos" subtitle="Realizados, por realizar y pendientes" />

      {missing.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-700"><strong>{missing.length} observación(es)</strong> todavía no tienen un trabajo correctivo asociado.</p>
          <button type="button" onClick={generate} className="shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-bold text-primary-dark hover:bg-accent-dark">
            ⚡ Generar en "{active.label}"
          </button>
        </div>
      )}

      <div className="flex gap-1 bg-slate-200 rounded-xl p-1" role="tablist">
        {tabs.map(t => (
          <button key={t.key} role="tab" aria-selected={activeTab === t.key} onClick={() => setActiveTab(t.key)} className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${activeTab === t.key ? 'bg-white text-primary shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
            {t.label}
            {t.items.length > 0 && <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-xs ${activeTab === t.key ? 'bg-primary text-white' : 'bg-slate-300 text-slate-600'}`}>{t.items.length}</span>}
          </button>
        ))}
      </div>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Trabajos {active.label.toLowerCase()}</p>
        <BulletEditor key={active.key} items={active.items} onChange={items => update({ [active.field]: items } as Partial<WizardData>)} placeholder={`Agregar trabajo ${active.label.toLowerCase()}...`} groups={WORK_GROUPS} suggestions={WORKS_SUGGESTIONS} />
      </Card>

      <Card>
        <FieldGroup label="Materiales principales utilizados">
          <textarea value={data.details.materialsPrincipales ?? ''} onChange={e => updateDetails({ materialsPrincipales: e.target.value })} placeholder="Ej. Conductor libre de halógenos 4 mm² marca X; protecciones termomagnéticas curva C certificadas SEC; diferencial 2P 25 A 30 mA." className={`${inputClass} min-h-20 resize-y`} />
        </FieldGroup>
      </Card>
    </div>
  );
}

// ─── Paso 5: Cuadro de cargas y esquema ─────────────────────────────────────

function Step5Loads({ data, update, updateDetails, userId }: { data: WizardData; update: Update; updateDetails: UpdateDetails; userId: string }) {
  const circuits = data.details.loadCircuits ?? [];
  const setCircuits = (next: LoadCircuit[]) => updateDetails({ loadCircuits: next });
  const patch = (id: string, p: Partial<LoadCircuit>) => setCircuits(circuits.map(c => (c.id === id ? { ...c, ...p } : c)));
  const summary = summarizeLoads(circuits);
  const cell = 'w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-mono outline-none focus:border-primary/40';

  return (
    <div className="space-y-6">
      <SectionHeader icon="⚡" title="Cuadro de cargas y esquema" subtitle="Cálculo automático de corriente, protección, conductor y caída de tensión" />

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cuadro de cargas</p>
            <p className="text-[11px] text-slate-400">Deja conductor y protección vacíos para usar la sugerencia (Ib ≤ In ≤ Iz y ΔV ≤ {MAX_VOLTAGE_DROP_PCT} %).</p>
          </div>
          <div className="flex gap-2">
            {!circuits.length && <button type="button" onClick={() => setCircuits(DEFAULT_LOAD_CIRCUITS())} className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary">Usar ejemplo residencial</button>}
            <button type="button" onClick={() => setCircuits([...circuits, newLoadCircuit({ name: `C${circuits.length + 1}` })])} className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-light">+ Circuito</button>
          </div>
        </div>

        <div className="overflow-x-auto -mx-1">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-2">Circuito</th><th className="pr-2 w-16">Fases</th><th className="pr-2 w-20">P (W)</th><th className="pr-2 w-14">cos φ</th><th className="pr-2 w-16">L (m)</th>
                <th className="pr-2 w-16 text-right">I (A)</th><th className="pr-2 w-24">Protección</th><th className="pr-2 w-24">Conductor</th><th className="pr-2 w-16 text-right">ΔV %</th><th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {circuits.map((c, i) => {
                const r = summary.results[i];
                return (
                  <tr key={c.id} className="border-b border-slate-100 align-top">
                    <td className="py-1.5 pr-2"><input value={c.name} onChange={e => patch(c.id, { name: e.target.value })} aria-label="Nombre del circuito" className={`${cell} font-sans`} /></td>
                    <td className="pr-2 py-1.5"><select value={c.phase} onChange={e => patch(c.id, { phase: e.target.value as LoadCircuit['phase'] })} aria-label="Fases" className={cell}><option value="mono">1F</option><option value="tri">3F</option></select></td>
                    <td className="pr-2 py-1.5"><input value={c.powerW} onChange={e => patch(c.id, { powerW: e.target.value })} inputMode="decimal" aria-label="Potencia en watts" className={`${cell} text-right`} /></td>
                    <td className="pr-2 py-1.5"><input value={c.powerFactor} onChange={e => patch(c.id, { powerFactor: e.target.value })} inputMode="decimal" aria-label="Factor de potencia" className={`${cell} text-right`} /></td>
                    <td className="pr-2 py-1.5"><input value={c.lengthM} onChange={e => patch(c.id, { lengthM: e.target.value })} inputMode="decimal" aria-label="Largo en metros" className={`${cell} text-right`} /></td>
                    <td className="pr-2 py-2.5 text-right font-mono font-semibold text-primary">{r.currentA !== null ? r.currentA.toFixed(1) : '—'}</td>
                    <td className="pr-2 py-1.5">
                      <select value={c.protectionA} onChange={e => patch(c.id, { protectionA: e.target.value })} aria-label="Protección" className={cell}>
                        <option value="">{r.suggestedProtectionA ? `Auto ${r.suggestedProtectionA} A` : 'Auto'}</option>
                        {BREAKER_SIZES.map(b => <option key={b} value={b}>{b} A</option>)}
                      </select>
                    </td>
                    <td className="pr-2 py-1.5">
                      <select value={c.conductorMm2} onChange={e => patch(c.id, { conductorMm2: e.target.value })} aria-label="Conductor" className={cell}>
                        <option value="">{r.suggestedConductorMm2 ? `Auto ${formatMm2(r.suggestedConductorMm2)}` : 'Auto'}</option>
                        {CONDUCTOR_AMPACITY.map(o => <option key={o.mm2} value={o.mm2}>{formatMm2(o.mm2)} mm²</option>)}
                      </select>
                    </td>
                    <td className={`pr-2 py-2.5 text-right font-mono font-semibold ${r.voltageDropPct !== null && r.voltageDropPct > MAX_VOLTAGE_DROP_PCT ? 'text-danger' : 'text-slate-700'}`}>{r.voltageDropPct !== null ? r.voltageDropPct.toFixed(2) : '—'}</td>
                    <td className="py-1.5">
                      <button type="button" onClick={() => setCircuits(circuits.filter(x => x.id !== c.id))} aria-label={`Quitar ${c.name}`} className="p-1 text-slate-300 hover:text-danger">✕</button>
                    </td>
                  </tr>
                );
              })}
              {circuits.map((c, i) => summary.results[i].warnings.length > 0 && (
                <tr key={`${c.id}-w`}><td colSpan={10} className="pb-1 text-[11px] text-danger">⚠ {c.name}: {summary.results[i].warnings.join(' ')}</td></tr>
              ))}
            </tbody>
            {circuits.length > 0 && (
              <tfoot>
                <tr className="bg-primary-surface/50 font-bold text-primary">
                  <td className="py-2 pl-1" colSpan={2}>TOTAL</td>
                  <td className="text-right pr-2 font-mono">{summary.totalW.toLocaleString('es-CL')}</td>
                  <td colSpan={7} className="pl-2 text-[11px] font-semibold">{summary.totalKw.toFixed(2)} kW · {summary.issues ? `${summary.issues} alerta(s)` : 'sin alertas'}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="text-[11px] text-slate-400 mt-2">I = P/(220·cos φ) monofásico · I = P/(√3·380·cos φ) trifásico · ΔV con ρ Cu 0,018 Ω·mm²/m. Capacidades referenciales NCh Elec 4/2003 (cobre en ducto).</p>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Esquema unilineal</p>
        <p className="text-xs text-slate-400 mb-3">Diagrama unifilar de la instalación.</p>
        <UploadZone userId={userId} folder="esquemas" url={data.schemaUrl} onUpload={url => update({ schemaUrl: url })} onClear={() => update({ schemaUrl: '' })} label="Subir esquema unilineal" hint="Foto del diagrama o imagen exportada" />
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Cálculos adjuntos (opcional)</p>
        <UploadZone userId={userId} folder="calculos" url={data.calcUrl} onUpload={url => update({ calcUrl: url })} onClear={() => update({ calcUrl: '' })} label="Subir planilla o cálculo" hint="Imagen de la planilla de cálculo" />
      </Card>
    </div>
  );
}

// ─── Paso 6: Pruebas y ensayos ──────────────────────────────────────────────

function Step6Tests({ data, update, updateDetails }: { data: WizardData; update: Update; updateDetails: UpdateDetails }) {
  const passed = data.tests.filter(t => t.status === 'cumple').length;
  const failed = data.tests.filter(t => t.status === 'no_cumple').length;
  const total = data.tests.length || 1;
  const types: TestType[] = ['continuidad', 'aislacion', 'tierra', 'bucle', 'diferencial'];
  const det = data.details;

  const replace = (t: TestResult) => update({ tests: data.tests.map(x => (x.id === t.id ? t : x)) });
  const remove = (id: string) => update({ tests: data.tests.filter(t => t.id !== id) });
  const duplicate = (t: TestResult) => {
    const count = data.tests.filter(x => x.type === t.type).length + 1;
    const copy = { ...makeTest(t.type, count), methodology: t.methodology };
    const idx = data.tests.findIndex(x => x.id === t.id);
    update({ tests: [...data.tests.slice(0, idx + 1), copy, ...data.tests.slice(idx + 1)] });
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="🧪" title="Pruebas y ensayos" subtitle="Al ingresar el valor se evalúa automáticamente contra el criterio (RIC N°19)" />

      <div className="flex items-center gap-3 bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden flex" role="img" aria-label={`${passed} cumplen, ${failed} no cumplen`}>
          <div className="bg-success h-full transition-all" style={{ width: `${(passed / total) * 100}%` }} />
          <div className="bg-danger h-full transition-all" style={{ width: `${(failed / total) * 100}%` }} />
        </div>
        <div className="flex items-center gap-3 shrink-0 text-xs font-semibold">
          <span className="text-success">{passed} cumple</span>
          {failed > 0 && <span className="text-danger">{failed} no cumple</span>}
          <span className="text-slate-400">{data.tests.length - passed - failed} pend.</span>
        </div>
      </div>

      {types.map(type => {
        const list = data.tests.filter(t => t.type === type);
        return (
          <div key={type} className="space-y-2">
            {list.map(test => (
              <TestResultRow key={test.id} test={test} onChange={replace} onDuplicate={() => duplicate(test)} onRemove={list.length > 1 ? () => remove(test.id) : undefined} />
            ))}
            {!list.length && <button type="button" onClick={() => update({ tests: [...data.tests, makeTest(type)] })} className="text-xs font-semibold text-primary">+ Agregar ensayo de {type}</button>}
            {type === 'tierra' && list.length > 0 && (
              <Card>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Detalle de la medición de puesta a tierra</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldGroup label="Método"><input value={det.groundingMethod ?? ''} onChange={e => updateDetails({ groundingMethod: e.target.value })} className={inputClass} /></FieldGroup>
                  <FieldGroup label="Tipo de terreno / condición"><input value={det.groundingSoil ?? ''} onChange={e => updateDetails({ groundingSoil: e.target.value })} placeholder="Ej. Arcilloso, seco" className={inputClass} /></FieldGroup>
                  <FieldGroup label="Distancia electrodo C (m)">
                    <input value={det.groundingDistanceC ?? ''} inputMode="decimal" onChange={e => {
                      const c = e.target.value;
                      const p = Number(c.replace(',', '.'));
                      updateDetails({ groundingDistanceC: c, groundingDistanceP: p > 0 ? (p * 0.62).toFixed(1).replace('.', ',') : det.groundingDistanceP });
                    }} className={inputClass} />
                  </FieldGroup>
                  <FieldGroup label="Distancia electrodo P – 62 % (m)"><input value={det.groundingDistanceP ?? ''} inputMode="decimal" onChange={e => updateDetails({ groundingDistanceP: e.target.value })} className={inputClass} /></FieldGroup>
                </div>
              </Card>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Paso fotos ─────────────────────────────────────────────────────────────

function StepPhotos({ data, update, userId }: { data: WizardData; update: Update; userId: string }) {
  const [cols, setCols] = useState<1 | 2 | 4>(2);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const photosRef = useRef(data.photos);
  photosRef.current = data.photos;

  const addPhotos = useCallback(async (files: File[]) => {
    setError('');
    setUploading(n => n + files.length);
    for (const file of files) {
      try {
        const { url } = await persistImage(userId, file, 'fotos');
        const current = photosRef.current;
        const photo: PhotoItem = { id: `ph-${uid().slice(0, 8)}`, url, caption: '', order: current.length };
        photosRef.current = [...current, photo];
        update({ photos: photosRef.current });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setUploading(n => n - 1);
      }
    }
  }, [update, userId]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const images = Array.from(event.clipboardData?.items ?? []).filter(item => item.type.startsWith('image/')).map(item => item.getAsFile()).filter((file): file is File => Boolean(file));
      if (!images.length) return;
      event.preventDefault();
      void addPhotos(images);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addPhotos]);

  const reorder = (photos: PhotoItem[]) => update({ photos: photos.map((p, i) => ({ ...p, order: i })) });
  const move = (id: string, delta: number) => {
    const idx = data.photos.findIndex(p => p.id === id);
    const target = idx + delta;
    if (target < 0 || target >= data.photos.length) return;
    const next = [...data.photos];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    reorder(next);
  };
  const setCover = (id: string) => {
    const photo = data.photos.find(p => p.id === id);
    if (photo) reorder([photo, ...data.photos.filter(p => p.id !== id)]);
  };
  const uncaptioned = data.photos.filter(p => !p.caption).length;

  return (
    <div className="space-y-5">
      <SectionHeader icon="📷" title="Informe fotográfico" subtitle="La primera foto se usa como portada del informe" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-xs text-slate-500 font-medium">{data.photos.length} foto(s)</p>
          {data.photos.length > 0 && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${uncaptioned ? 'bg-warning-surface text-warning border-warning/20' : 'bg-success-surface text-success border-success/20'}`}>
              {data.photos.length - uncaptioned}/{data.photos.length} con rótulo
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5" role="group" aria-label="Columnas">
          {([1, 2, 4] as const).map(c => (
            <button key={c} type="button" onClick={() => setCols(c)} aria-pressed={cols === c} className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-all ${cols === c ? 'bg-primary text-white shadow-sm' : 'text-slate-400 hover:text-primary'}`}>{c}×</button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-danger-surface px-3 py-2 text-xs text-danger">{error}</p>}

      <div className={`grid gap-3 ${cols === 1 ? 'grid-cols-1' : cols === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
        {data.photos.map((photo, i) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            index={i}
            total={data.photos.length}
            isCover={i === 0}
            onAdd={files => void addPhotos(files)}
            onCaptionChange={(id, caption) => update({ photos: data.photos.map(p => (p.id === id ? { ...p, caption } : p)) })}
            onRemove={id => reorder(data.photos.filter(p => p.id !== id))}
            onMove={move}
            onSetCover={setCover}
            captionSuggestions={PHOTO_CAPTIONS}
          />
        ))}
        <PhotoCard index={data.photos.length} onAdd={files => void addPhotos(files)} onCaptionChange={() => {}} onRemove={() => {}} uploading={uploading > 0} />
      </div>

      <div className="bg-accent/10 border border-accent/20 rounded-xl p-4">
        <p className="text-xs font-semibold text-accent-dark mb-0.5">Rótulos en mayúsculas</p>
        <p className="text-xs text-slate-600 leading-relaxed">Escribe o elige uno sugerido. Ej: "TABLERO DE HABITACIONES / CAMBIO DE ALIMENTADORES". Las fotos se comprimen automáticamente antes de subirlas.</p>
      </div>
    </div>
  );
}

// ─── Revisión final ─────────────────────────────────────────────────────────

function StepReview({ data, updateDetails, reportType, user, onGoToStep, stepTitles }: { data: WizardData; update: Update; updateDetails: UpdateDetails; reportType: ReportType; user: UserProfile; onGoToStep: (s: number) => void; stepTitles: string[] }) {
  const stepOf = (title: string) => stepTitles.indexOf(title) + 1;
  const photosStep = stepOf('Informe fotográfico');
  const det = data.details;
  const expired = data.instruments.filter(i => i.selected && calibrationStatus(i.calibrationDate) === 'expired');
  const highWithoutWork = data.observations.filter(o => o.severity === 'Alta').length > 0 && !data.worksRealized.length && !data.worksTodo.length && !data.worksPending.length;
  const loads = summarizeLoads(det.loadCircuits ?? []);

  const checks: { label: string; ok: boolean; step: number; warn?: boolean }[] = [
    { label: 'Nombre del proyecto', ok: !!data.projectName, step: 1 },
    { label: 'Cliente y RUT válido', ok: !!data.client && (!data.clientRut || isValidRut(data.clientRut)), step: 1 },
    { label: 'Dirección y comuna', ok: !!data.address && !!data.commune, step: 1 },
    { label: 'Fotos con rótulo', ok: data.photos.length > 0 && data.photos.every(p => p.caption), step: photosStep },
  ];
  if (reportType !== 'imagenes') {
    checks.push(
      { label: 'Normativa seleccionada', ok: data.norms.length > 0, step: stepOf('Normas e instrumentos') },
      { label: 'Instrumentos con calibración vigente', ok: data.instruments.some(i => i.selected) && !expired.length, step: stepOf('Normas e instrumentos') },
      { label: 'Observaciones con norma y criticidad', ok: data.observations.length > 0 && data.observations.every(o => o.norm && o.severity), step: stepOf(reportType === 'inicial' ? 'Observaciones' : 'Inspección inicial') },
      { label: 'Trabajos asociados a hallazgos críticos', ok: !highWithoutWork, step: stepOf(reportType === 'inicial' ? 'Trabajos pendientes' : 'Trabajos') },
      { label: 'Cuadro de cargas sin alertas', ok: (det.loadCircuits?.length ?? 0) > 0 && loads.issues === 0, step: stepOf('Cuadro de cargas'), warn: true },
    );
  }
  if (reportType === 'verificacion') {
    checks.push({ label: 'Todos los ensayos medidos', ok: data.tests.every(t => t.status !== 'pendiente'), step: stepOf('Pruebas y ensayos') });
  }
  const complete = checks.filter(f => f.ok).length;

  const autoGenerate = () => {
    const result = generateConclusions({
      observations: data.observations, tests: reportType === 'verificacion' ? data.tests : [],
      worksRealized: data.worksRealized, worksPending: data.worksPending, worksTodo: data.worksTodo,
      loadCircuits: det.loadCircuits, installationType: data.installationType,
    });
    updateDetails(result);
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="✅" title="Revisión final" subtitle="Verifica el contenido, redacta conclusiones y finaliza" />

      <Card>
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-bold text-slate-800">Completitud del informe</p>
          <span className={`text-sm font-bold ${complete === checks.length ? 'text-success' : 'text-warning'}`}>{complete}/{checks.length}</span>
        </div>
        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-4">
          <div className={`h-full rounded-full transition-all ${complete === checks.length ? 'bg-success' : 'bg-accent'}`} style={{ width: `${(complete / checks.length) * 100}%` }} />
        </div>
        <div className="space-y-1.5">
          {checks.map(f => (
            <button key={f.label} type="button" onClick={() => !f.ok && onGoToStep(f.step)} className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-slate-50">
              <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold text-white ${f.ok ? 'bg-success' : f.warn ? 'bg-warning' : 'bg-slate-300'}`}>{f.ok ? '✓' : '!'}</span>
              <span className={`text-xs ${f.ok ? 'text-slate-700' : 'text-slate-500'}`}>{f.label}</span>
              {!f.ok && <span className="text-xs text-primary font-medium ml-auto">Ir al paso {f.step} →</span>}
            </button>
          ))}
        </div>
        {expired.length > 0 && <p className="mt-3 text-xs text-danger">Calibración vencida: {expired.map(i => i.name).join(', ')}.</p>}
      </Card>

      {reportType !== 'imagenes' && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-slate-800">Conclusiones y recomendaciones</p>
              <p className="text-xs text-slate-400">Se redactan a partir de observaciones, trabajos, ensayos y cuadro de cargas. Puedes editarlas.</p>
            </div>
            <button type="button" onClick={autoGenerate} className="rounded-lg bg-accent px-3 py-2 text-xs font-bold text-primary-dark hover:bg-accent-dark">⚡ {det.conclusions ? 'Regenerar' : 'Generar automáticamente'}</button>
          </div>
          <FieldGroup label="Conclusiones">
            <textarea value={det.conclusions ?? ''} onChange={e => updateDetails({ conclusions: e.target.value })} placeholder="Si lo dejas vacío, el informe usará el texto generado automáticamente." className={`${inputClass} min-h-32 resize-y`} />
          </FieldGroup>
          <div className="mt-3">
            <FieldGroup label="Recomendaciones (una por línea)">
              <textarea value={det.recommendations ?? ''} onChange={e => updateDetails({ recommendations: e.target.value })} className={`${inputClass} min-h-24 resize-y`} />
            </FieldGroup>
          </div>
        </Card>
      )}

      <Card>
        <p className="text-sm font-bold text-slate-800 mb-3">Firmas y revisión</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FieldGroup label="N° de revisión"><input value={det.revisionNumber ?? '00'} onChange={e => updateDetails({ revisionNumber: e.target.value })} maxLength={4} className={inputClass} /></FieldGroup>
          <FieldGroup label="Revisado por"><input value={det.reviewerName ?? ''} onChange={e => updateDetails({ reviewerName: e.target.value })} placeholder="Nombre" className={inputClass} /></FieldGroup>
          <FieldGroup label="Cargo del revisor"><input value={det.reviewerRole ?? ''} onChange={e => updateDetails({ reviewerRole: e.target.value })} placeholder="Ej. Ingeniero eléctrico" className={inputClass} /></FieldGroup>
        </div>
        <p className="mt-2 text-xs text-slate-400">Preparado por: <strong>{user.name || user.email}</strong>{user.licenseClass ? ` · Instalador Clase ${user.licenseClass}` : ''}. La firma digital se toma de Mi perfil.</p>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Resumen</p>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          {[
            ['Observaciones', data.observations.length],
            ['Trabajos', data.worksRealized.length + data.worksTodo.length + data.worksPending.length],
            ['Ensayos medidos', data.tests.filter(t => t.status !== 'pendiente').length],
            ['Fotos', data.photos.length],
          ].map(([label, value]) => (
            <div key={label as string} className="rounded-xl bg-slate-50 p-3">
              <p className="text-xl font-black text-primary">{value}</p>
              <p className="text-slate-500">{label}</p>
            </div>
          ))}
        </div>
        {data.photos.length > 0 && (
          <div className="mt-4 grid grid-cols-4 gap-2">
            {data.photos.slice(0, 4).map(p => (
              <div key={p.id} className="aspect-[4/3] overflow-hidden rounded border border-slate-200 bg-slate-100">
                <img src={p.url} alt={p.caption} className="h-full w-full object-cover" />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ─── Primitivas ─────────────────────────────────────────────────────────────

function SectionHeader({ icon, title, subtitle }: { icon: string; title: string; subtitle: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-10 h-10 bg-primary-surface rounded-xl flex items-center justify-center text-xl shrink-0" aria-hidden="true">{icon}</div>
      <div>
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">{children}</div>;
}

function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">{label}</span>
      {children}
    </label>
  );
}

const inputClass = 'w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary/50 focus:bg-white focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300';

function UploadZone({ userId, folder, url, onUpload, onClear, label, hint }: { userId: string; folder: string; url: string; onUpload: (url: string) => void; onClear: () => void; label: string; hint: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handle = async (file: File | null | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const { url: saved } = await persistImage(userId, file, folder);
      onUpload(saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (url) {
    return (
      <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-video">
        <img src={url} alt={label} className="w-full h-full object-contain bg-slate-50" />
        <button type="button" onClick={onClear} aria-label="Quitar imagen" className="absolute top-2 right-2 w-7 h-7 bg-danger/90 text-white rounded-full flex items-center justify-center hover:bg-danger">✕</button>
      </div>
    );
  }
  return (
    <div
      tabIndex={0}
      role="button"
      onPaste={e => { const image = Array.from(e.clipboardData.items).find(item => item.type.startsWith('image/'))?.getAsFile(); if (image) { e.preventDefault(); void handle(image); } }}
      onClick={() => inputRef.current?.click()}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); void handle(e.dataTransfer.files[0]); }}
      className="aspect-video border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-primary-surface/20 transition-all focus:outline-none focus:ring-2 focus:ring-primary/20"
    >
      <svg className="w-8 h-8 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
      <div className="text-center">
        <p className="text-sm font-semibold text-slate-500">{busy ? 'Subiendo…' : label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{hint} · arrastra, pega o toca</p>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={e => { void handle(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
