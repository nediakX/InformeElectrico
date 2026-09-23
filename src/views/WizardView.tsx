import { useState, useEffect, useRef } from 'react';
import { ReportType, WizardData, Instrument, BulletItem, TestResult, PhotoItem, VoltageLevel } from '../types';
import { WizardProgress, AutoSaveIndicator, BulletEditor, PhotoCard, TestResultRow } from '../components/SharedComponents';
import { CHILE_REGIONS, COMMUNES_BY_REGION } from '../data/chileLocations';
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';

interface Props {
  reportType: ReportType;
  initialData?: Partial<WizardData>;
  offlineDraftKey?: string;
  onSaveDraft: (data: WizardData, step: number) => void;
  onFinish: (data: WizardData) => void;
  onBack: () => void;
}

const DEFAULT_INSTRUMENTS: Instrument[] = [
  { id: 'i1', name: 'Multímetro', model: 'Fluke 87V', selected: true, calibrationDate: '2024-08-15' },
  { id: 'i2', name: 'Med. Resistencia Aislación', model: 'Fluke 1507', selected: true, calibrationDate: '2024-08-15' },
  { id: 'i3', name: 'Telurímetro', model: 'Fluke 1625-2', selected: true, calibrationDate: '2024-08-15' },
  { id: 'i4', name: 'Luxómetro', model: 'Minipa MLM-1020', selected: false, calibrationDate: '' },
  { id: 'i5', name: 'Certificador Metrel', model: 'Metrel MI 3102H', selected: false, calibrationDate: '' },
  { id: 'i6', name: 'Pinza Amperimétrica', model: 'Fluke 376', selected: false, calibrationDate: '' },
];

const ALL_NORMS = [
  ...Array.from({ length: 19 }, (_, index) => `RIC N°${index + 1}`),
  'DS 8/2019', 'NCh Elec 4/2003', 'NCh 1552', 'Código Eléctrico',
];
const RIC_NORMS = ALL_NORMS.filter(norm => norm.startsWith('RIC'));
const COMPLEMENTARY_NORMS = ALL_NORMS.filter(norm => !norm.startsWith('RIC'));
const RECOMMENDED_NORMS = ['RIC N°1', 'DS 8/2019'];
const VOLTAGE_LEVELS: VoltageLevel[] = ['Baja tensión', 'Media tensión', 'Alta tensión'];

const OBSERVATION_SUGGESTIONS = [
  'Conductores expuestos o sin protección mecánica en tramos visibles.',
  'Aislación de conductores dañada, reseca o con cobre expuesto.',
  'Tablero eléctrico sin tapa, con partes energizadas accesibles o en mal estado.',
  'Circuitos del tablero sin identificación o con rotulación ilegible.',
  'Protecciones termomagnéticas sobredimensionadas para la sección del conductor.',
  'Conexiones sueltas, recalentadas o con signos de carbonización en el tablero.',
  'Empalmes realizados fuera de cajas de conexión o sin aislación adecuada.',
  'Sistema de puesta a tierra inexistente, interrumpido o con conexión deficiente.',
  'Interruptor diferencial ausente, mal conectado o sin disparo al realizar la prueba.',
  'Tomacorrientes sin conductor de protección o con polaridad invertida.',
  'Canalizaciones quebradas, deformadas o sin fijación suficiente.',
  'Instalación eléctrica expuesta a humedad sin envolvente o protección adecuada.',
  'Iluminación de emergencia ausente o fuera de servicio en vías de evacuación.',
  'Tablero instalado en un lugar de difícil acceso o sin espacio de trabajo suficiente.',
];

const WORKS_SUGGESTIONS = [
  'Cambio total de conductores por sección inadecuada según cálculo de carga',
  'Instalación de tablero general de distribución con protecciones termomagnéticas',
  'Instalación de sistema de puesta a tierra con electrodo de cobre desnudo 35 mm²',
  'Instalación de interruptor diferencial de 30 mA en circuitos de enchufes',
  'Reemplazo de empalme aéreo por empalme subterráneo',
  'Identificación de circuitos en tablero con etiquetas permanentes',
  'Instalación de canalizaciones plásticas tipo Conduit 20 mm',
  'Pruebas y ensayos de continuidad, aislación y puesta a tierra',
  'Confección de esquema unilineal actualizado',
  'Tramitación de certificado de instalación ante SEC',
];

const DEFAULT_TESTS: TestResult[] = [
  { id: 't1', type: 'continuidad', label: 'Continuidad de conductores', value: '', unit: 'Ω', methodology: 'Verificación de continuidad eléctrica conforme RIC N°1 Art. 4.3.7. Medición punto a punto con multímetro Fluke 87V.', status: 'pendiente' },
  { id: 't2', type: 'aislacion', label: 'Resistencia de aislamiento', value: '', unit: 'MΩ', methodology: 'Medición de resistencia de aislación conforme RIC N°1 Art. 4.3.5. Tensión de prueba 500 VDC con Fluke 1507.', status: 'pendiente' },
  { id: 't3', type: 'tierra', label: 'Resistencia de puesta a tierra', value: '', unit: 'Ω', methodology: 'Medición de resistencia de electrodo de tierra conforme RIC N°1 Art. 3.2.10 y NCh Elec 4/2003. Método de tres puntos con telurímetro Fluke 1625-2.', status: 'pendiente' },
  { id: 't4', type: 'bucle', label: 'Impedancia de bucle de falla', value: '', unit: 'mΩ', methodology: 'Verificación de impedancia de bucle conforme DS 8/2019 Art. 18. Medición con certificador Metrel MI 3102H.', status: 'pendiente' },
  { id: 't5', type: 'diferencial', label: 'Verificación de diferenciales', value: '', unit: 'ms', methodology: 'Ensayo de disparo de interruptores diferenciales conforme RIC N°1 Art. 4.3.9. Corriente de ensayo 30 mA, disparo máximo 300 ms.', status: 'pendiente' },
];

let photoIdCounter = 100;

function defaultWizardData(): WizardData {
  return {
    projectName: '',
    objective: '',
    scope: '',
    installationType: 'Casa habitación',
    voltageLevel: 'Baja tensión',
    client: '',
    clientRut: '',
    address: '',
    commune: '',
    region: 'Región Metropolitana',
    utmX: '',
    utmY: '',
    date: new Date().toISOString().slice(0, 10),
    norms: ['RIC N°1', 'DS 8/2019'],
    instruments: DEFAULT_INSTRUMENTS,
    plantPhotoUrl: '',
    observations: [],
    worksRealized: [],
    worksPending: [],
    worksTodo: [],
    schemaUrl: '',
    calcUrl: '',
    tests: DEFAULT_TESTS,
    photos: [],
  };
}

const TOTAL_STEPS_BY_TYPE: Record<ReportType, number> = {
  verificacion: 8,
  inicial: 7,
  imagenes: 3,
};

const STEP_TITLES: Record<ReportType, string[]> = {
  verificacion: ['Datos generales', 'Normas e instrumentos', 'Inspección inicial', 'Trabajos', 'Esquema y cálculos', 'Pruebas y ensayos', 'Informe fotográfico', 'Revisión final'],
  inicial: ['Datos generales', 'Normas e instrumentos', 'Inspección inicial', 'Trabajos pendientes', 'Esquema', 'Informe fotográfico', 'Revisión final'],
  imagenes: ['Datos generales', 'Informe fotográfico', 'Revisión final'],
};

const DEFAULT_OBJECTIVES: Record<ReportType, string> = {
  verificacion: 'Verificar el estado de la instalación eléctrica, documentar los hallazgos y registrar los ensayos realizados.',
  inicial: 'Documentar el levantamiento inicial de la instalación eléctrica y definir las acciones necesarias.',
  imagenes: 'Registrar mediante fotografías el estado y las condiciones visibles de la instalación eléctrica.',
};

const DEFAULT_SCOPES: Record<ReportType, string> = {
  verificacion: 'Comprende la inspección visual, revisión de tableros y circuitos accesibles, registro fotográfico y pruebas indicadas en este informe. Se excluyen elementos que no pudieron ser inspeccionados.',
  inicial: 'Comprende el levantamiento de los antecedentes generales, normativa aplicable, observaciones visibles, trabajos pendientes y registro fotográfico de la instalación.',
  imagenes: 'Comprende únicamente el registro fotográfico y la descripción de los elementos visibles incluidos en este informe.',
};

export default function WizardView({ reportType, initialData, offlineDraftKey, onSaveDraft, onFinish, onBack }: Props) {
  const storageKey = offlineDraftKey ? `infoelec-wizard-${offlineDraftKey}` : null;
  const [step, setStep] = useState<number>(() => {
    if (!storageKey) return 1;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return typeof saved.step === 'number' && saved.step >= 1 ? saved.step : 1;
    } catch {
      return 1;
    }
  });
  const [data, setData] = useState<WizardData>(() => {
    let localDraft: Partial<WizardData> = {};
    if (storageKey) {
      try {
        localDraft = JSON.parse(localStorage.getItem(storageKey) || '{}')?.data ?? {};
      } catch {
        localDraft = {};
      }
    }
    const base = { ...defaultWizardData(), ...localDraft, ...initialData };
    return {
      ...base,
      objective: base.objective || DEFAULT_OBJECTIVES[reportType],
      scope: base.scope || DEFAULT_SCOPES[reportType],
    };
  });
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const savedAtRef = useRef<number>(Date.now());
  const [elapsedLabel, setElapsedLabel] = useState('hace un momento');
  const totalSteps = TOTAL_STEPS_BY_TYPE[reportType];
  const stepTitles = STEP_TITLES[reportType];

  useEffect(() => {
    if (!storageKey) return;
    localStorage.setItem(storageKey, JSON.stringify({ data, step, savedAt: Date.now() }));
  }, [data, step, storageKey]);

  // Real elapsed-time auto-save
  useEffect(() => {
    const save = setInterval(() => {
      onSaveDraft(data, step);
      savedAtRef.current = Date.now();
      setElapsedLabel('hace un momento');
    }, 30000);

    const tick = setInterval(() => {
      const secs = Math.floor((Date.now() - savedAtRef.current) / 1000);
      if (secs < 10) setElapsedLabel('hace un momento');
      else if (secs < 60) setElapsedLabel(`hace ${secs}s`);
      else if (secs < 120) setElapsedLabel('hace 1 min');
      else setElapsedLabel(`hace ${Math.floor(secs / 60)} min`);
    }, 5000);

    const handleOnline = () => {
      setIsOffline(false);
      onSaveDraft(data, step);
    };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      clearInterval(save);
      clearInterval(tick);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [data, step, onSaveDraft]);

  const update = (patch: Partial<WizardData>) => setData(d => ({ ...d, ...patch }));

  const goNext = () => {
    onSaveDraft(data, step);
    savedAtRef.current = Date.now();
    setElapsedLabel('hace un momento');
    if (step < totalSteps) setStep(s => s + 1);
    else onFinish(data);
    window.scrollTo(0, 0);
  };

  const goPrev = () => {
    if (step > 1) { setStep(s => s - 1); window.scrollTo(0, 0); }
    else onBack();
  };

  // Map wizard step number to logical section (for imagenes template step mapping)
  const getStepContent = () => {
    if (reportType === 'imagenes') {
      if (step === 1) return <Step1General data={data} update={update} offline={isOffline} />;
      if (step === 2) return <Step7Photos data={data} update={update} />;
      if (step === 3) return <Step8Review data={data} reportType={reportType} onGoToStep={setStep} />;
    }
    if (reportType === 'inicial') {
      if (step === 1) return <Step1General data={data} update={update} offline={isOffline} />;
      if (step === 2) return <Step2Norms data={data} update={update} />;
      if (step === 3) return <Step3Inspection data={data} update={update} />;
      if (step === 4) return <Step4Works data={data} update={update} initialTab="pending" />;
      if (step === 5) return <Step5Schema data={data} update={update} />;
      if (step === 6) return <Step7Photos data={data} update={update} />;
      if (step === 7) return <Step8Review data={data} reportType={reportType} onGoToStep={setStep} />;
    }
    // verificacion (default)
    if (step === 1) return <Step1General data={data} update={update} offline={isOffline} />;
    if (step === 2) return <Step2Norms data={data} update={update} />;
    if (step === 3) return <Step3Inspection data={data} update={update} />;
    if (step === 4) return <Step4Works data={data} update={update} initialTab="realized" />;
    if (step === 5) return <Step5Schema data={data} update={update} />;
    if (step === 6) return <Step6Tests data={data} update={update} />;
    if (step === 7) return <Step7Photos data={data} update={update} />;
    if (step === 8) return <Step8Review data={data} reportType={reportType} onGoToStep={setStep} />;
    return null;
  };

  const isLastStep = step === totalSteps;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Sticky wizard header */}
      <header className="bg-primary text-white sticky top-0 z-20 shadow-md">
        <div className="max-w-3xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between mb-2.5">
            <button
              onClick={goPrev}
              className="flex items-center gap-1.5 text-primary-surface/70 hover:text-white text-sm transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
              </svg>
              {step === 1 ? 'Salir' : 'Anterior'}
            </button>

            <div className="flex items-center gap-2">
              {isOffline && (
                <div className="flex items-center gap-1 text-xs bg-warning/20 text-warning px-2 py-0.5 rounded-full border border-warning/30">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55M5 12.55a10.94 10.94 0 0 1 5.17-2.39M10.71 5.05A16 16 0 0 1 22.56 9M1.42 9a15.91 15.91 0 0 1 4.7-2.88M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/>
                  </svg>
                  Sin conexión
                </div>
              )}
              <AutoSaveIndicator elapsed={elapsedLabel} />
            </div>
          </div>
          <WizardProgress current={step} total={totalSteps} stepNames={stepTitles} />
        </div>
      </header>

      {/* Step content */}
      <main className="flex-1 max-w-3xl mx-auto w-full px-4 py-6 pb-28">
        {getStepContent()}
      </main>

      {/* Bottom nav */}
      <div className="relative z-[1000] sticky bottom-0 bg-white border-t border-slate-200 shadow-lg">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            onClick={() => { onSaveDraft(data, step); onBack(); }}
            className="px-4 py-2.5 text-sm text-slate-500 hover:text-primary border border-slate-200 rounded-xl font-medium transition-colors"
          >
            Guardar borrador
          </button>
          <div className="flex gap-2">
            {step > 1 && (
              <button
                onClick={goPrev}
                className="px-4 py-2.5 text-sm text-primary bg-primary-surface hover:bg-primary-surface/70 rounded-xl font-semibold transition-colors"
              >
                Anterior
              </button>
            )}
            <button
              onClick={goNext}
              className="px-5 py-2.5 text-sm bg-primary hover:bg-primary-light text-white rounded-xl font-semibold transition-colors flex items-center gap-2"
            >
              {isLastStep ? (
                <>
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                  Finalizar informe
                </>
              ) : (
                <>
                  Siguiente
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
                  </svg>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Step 1: Datos Generales ─────────────────────────────────────────────────

function Step1General({ data, update, offline }: { data: WizardData; update: (p: Partial<WizardData>) => void; offline: boolean }) {
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const selectedPoint = data.utmX && data.utmY ? [Number(data.utmY), Number(data.utmX)] as LatLngExpression : null;

  const useGPS = () => {
    if (!navigator.geolocation) {
      setLocationMessage('Este dispositivo no permite obtener la ubicación.');
      return;
    }
    setLocationLoading(true);
    setLocationMessage('Buscando tu ubicación...');
    navigator.geolocation.getCurrentPosition(
      pos => {
        update({ utmX: pos.coords.longitude.toFixed(6), utmY: pos.coords.latitude.toFixed(6) });
        setLocationLoading(false);
        setLocationMessage('Ubicación guardada. El mapa se actualizó.');
      },
      error => {
        setLocationLoading(false);
        setLocationMessage(error.code === error.PERMISSION_DENIED
          ? 'Permiso de ubicación denegado. Puedes seleccionar el punto en el mapa.'
          : 'No se pudo obtener la ubicación. Puedes seleccionar el punto en el mapa.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="📋" title="Datos generales" subtitle="Información principal del proyecto y ubicación" />

      <Card>
        <FieldGroup label="Nombre del proyecto">
          <input value={data.projectName} onChange={e => update({ projectName: e.target.value })}
            placeholder="Ej: Edificio de Oficinas Apatitas — Verificación Eléctrica"
            className={inputClass} />
        </FieldGroup>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FieldGroup label="Objetivo del informe">
            <textarea
              value={data.objective}
              onChange={e => update({ objective: e.target.value })}
              placeholder="Ej: Verificar el estado de la instalación eléctrica y documentar los ensayos realizados."
              className={`${inputClass} min-h-28 resize-y`}
            />
          </FieldGroup>
          <FieldGroup label="Alcance del informe">
            <textarea
              value={data.scope}
              onChange={e => update({ scope: e.target.value })}
              placeholder="Ej: Comprende tablero general, tableros de distribución y circuitos inspeccionados. Excluye canalizaciones no accesibles."
              className={`${inputClass} min-h-28 resize-y`}
            />
          </FieldGroup>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <FieldGroup label="Tipo de instalación">
            <select value={data.installationType} onChange={e => update({ installationType: e.target.value })} className={inputClass}>
              {['Casa habitación', 'Edificio residencial', 'Edificio de oficinas', 'Local comercial', 'Industrial', 'Centro de salud', 'Bodega', 'Otro'].map(o => (
                <option key={o}>{o}</option>
              ))}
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
          <FieldGroup label="Nombre del cliente">
            <input value={data.client} onChange={e => update({ client: e.target.value })}
              placeholder="Empresa o persona" className={inputClass} />
          </FieldGroup>
          <FieldGroup label="RUT cliente">
            <input value={data.clientRut} onChange={e => update({ clientRut: e.target.value })}
              placeholder="76.123.456-7" className={inputClass} />
          </FieldGroup>
        </div>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-4">Ubicación</p>
        <div className="space-y-4">
          <FieldGroup label="Dirección">
            <input value={data.address} onChange={e => update({ address: e.target.value })}
              placeholder="Av. Apoquindo 3000, dpto. 502" className={inputClass} />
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
              <button
                onClick={useGPS}
                disabled={locationLoading}
                className="flex items-center gap-1 text-xs text-primary hover:text-primary-light font-semibold"
              >
                <svg className={`w-3.5 h-3.5 ${locationLoading ? 'animate-spin' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                {locationLoading ? 'Buscando ubicación...' : 'Usar mi ubicación actual'}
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
            <p className="mt-1 text-xs text-slate-400">Haz clic en el mapa para seleccionar el punto. Coordenadas guardadas en WGS84.</p>
            {locationMessage && <p className="mt-1 text-xs text-primary">{locationMessage}</p>}
            {offline && <p className="mt-1 text-xs text-warning">Sin conexión: las coordenadas y el avance se guardan en este dispositivo.</p>}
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
  useEffect(() => {
    if (point) map.flyTo(point, Math.max(map.getZoom(), 15), { duration: 0.6 });
  }, [map, point]);
  return null;
}

function MapLocationCenter({ region, commune }: { region: string; commune: string }) {
  const map = useMap();

  useEffect(() => {
    if (!commune) return;
    const controller = new AbortController();
    const query = encodeURIComponent(`${commune}, ${region}, Chile`);
    fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=cl&q=${query}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    }).then(response => response.json()).then(results => {
      const place = results[0];
      if (place) map.flyTo([Number(place.lat), Number(place.lon)], 12, { duration: 0.8 });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [commune, region, map]);

  return null;
}

// ─── Step 2: Normas e Instrumentos ──────────────────────────────────────────

function Step2Norms({ data, update }: { data: WizardData; update: (p: Partial<WizardData>) => void }) {
  const toggleNorm = (norm: string) => {
    update({ norms: data.norms.includes(norm) ? data.norms.filter(n => n !== norm) : [...data.norms, norm] });
  };
  const allRicSelected = RIC_NORMS.every(norm => data.norms.includes(norm));
  const toggleAllRic = () => {
    update({
      norms: allRicSelected
        ? data.norms.filter(norm => !RIC_NORMS.includes(norm))
        : Array.from(new Set([...data.norms, ...RIC_NORMS])),
    });
  };
  const selectedInstrumentCount = data.instruments.filter(instrument => instrument.selected).length;
  const toggleInstrument = (id: string) => {
    update({ instruments: data.instruments.map(i => i.id === id ? { ...i, selected: !i.selected } : i) });
  };
  const updateCalibDate = (id: string, date: string) => {
    update({ instruments: data.instruments.map(i => i.id === id ? { ...i, calibrationDate: date } : i) });
  };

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
            <button
              type="button"
              onClick={toggleAllRic}
              className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary hover:border-primary/40"
            >
              {allRicSelected ? 'Quitar RIC 1-19' : 'Seleccionar RIC 1-19'}
            </button>
            <button
              type="button"
              onClick={() => update({ norms: Array.from(new Set([...data.norms, ...RECOMMENDED_NORMS])) })}
              className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary hover:border-primary/40"
            >
              Usar recomendadas
            </button>
            <button
              type="button"
              onClick={() => update({ norms: [] })}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:border-slate-300 hover:text-slate-700"
            >
              Limpiar
            </button>
          </div>
        </div>
        <NormGroup title="Reglamentos RIC" norms={RIC_NORMS} selected={data.norms} onToggle={toggleNorm} />
        <NormGroup title="Normas complementarias" norms={COMPLEMENTARY_NORMS} selected={data.norms} onToggle={toggleNorm} />
        {data.norms.length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500">{data.norms.length} norma{data.norms.length === 1 ? '' : 's'} seleccionada{data.norms.length === 1 ? '' : 's'}</p>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-4 flex items-start justify-between border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Instrumentos de medición</p>
            <p className="mt-1 text-xs text-slate-400">Marca los equipos utilizados y registra su calibración.</p>
          </div>
          <span className="rounded-full bg-primary-surface px-2.5 py-1 text-xs font-bold text-primary">
            {selectedInstrumentCount} seleccionado{selectedInstrumentCount === 1 ? '' : 's'}
          </span>
        </div>
        <div className="space-y-3">
          {data.instruments.map(inst => (
            <div key={inst.id} className={`rounded-xl border p-3.5 transition-all ${inst.selected ? 'border-primary/30 bg-primary-surface/50' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => toggleInstrument(inst.id)}
                  aria-pressed={inst.selected}
                  aria-label={`${inst.selected ? 'Quitar' : 'Seleccionar'} ${inst.name}`}
                  className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${
                    inst.selected ? 'bg-primary border-primary' : 'border-slate-300 bg-white hover:border-primary/50'
                  }`}
                >
                  {inst.selected && (
                    <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold ${inst.selected ? 'text-primary' : 'text-slate-500'}`}>{inst.name}</p>
                      <p className="text-xs text-slate-400 font-mono">{inst.model}</p>
                    </div>
                    {inst.selected && (
                      <div className="w-full shrink-0 sm:w-auto">
                        <label className="text-xs text-slate-500 block mb-0.5">Calibración</label>
                        <input
                          type="date"
                          value={inst.calibrationDate}
                          onChange={e => updateCalibDate(inst.id, e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-primary/40 sm:w-36"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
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
            <button
              key={norm}
              type="button"
              onClick={() => onToggle(norm)}
              aria-pressed={isSelected}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                isSelected
                  ? 'border-primary bg-primary text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-primary/40 hover:text-primary'
              }`}
            >
              {isSelected && <span className="mr-1">✓</span>}
              {norm}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Step 3: Inspección Inicial ──────────────────────────────────────────────

function Step3Inspection({ data, update }: { data: WizardData; update: (p: Partial<WizardData>) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const pastePlantImage = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const image = Array.from(event.clipboardData.items).find(item => item.type.startsWith('image/'))?.getAsFile();
    if (!image) return;
    event.preventDefault();
    update({ plantPhotoUrl: URL.createObjectURL(image) });
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="🔍" title="Inspección inicial" subtitle="Imagen de planta/emplazamiento y observaciones normativas" />

      <Card onPaste={pastePlantImage}>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Planta o imagen de emplazamiento</p>
        {data.plantPhotoUrl ? (
          <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-video">
            <img src={data.plantPhotoUrl} alt="Planta" className="w-full h-full object-contain bg-slate-50" />
            <button
              onClick={() => update({ plantPhotoUrl: '' })}
              className="absolute top-2 right-2 w-7 h-7 bg-danger/90 text-white rounded-full flex items-center justify-center hover:bg-danger"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        ) : (
          <div
            onClick={() => fileRef.current?.click()}
            className="aspect-video border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-primary-surface/20 transition-all"
          >
            <svg className="w-10 h-10 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <polyline points="21 15 16 10 5 21"/>
            </svg>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-500">Subir planta o imagen de emplazamiento</p>
              <p className="text-xs text-slate-400 mt-0.5">Toca para abrir cámara o galería</p>
            </div>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) update({ plantPhotoUrl: URL.createObjectURL(f) });
          }} />
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Observaciones de inspección</p>
        <p className="text-xs text-slate-400 mb-4">Registra las fallas típicas y hallazgos de incumplimiento encontrados durante la inspección visual.</p>
        <BulletEditor
          items={data.observations}
          onChange={obs => update({ observations: obs })}
          placeholder="Agregar observación normativa..."
          suggestions={OBSERVATION_SUGGESTIONS}
        />
      </Card>
    </div>
  );
}

// ─── Step 4: Trabajos ────────────────────────────────────────────────────────

function Step4Works({ data, update, initialTab }: { data: WizardData; update: (p: Partial<WizardData>) => void; initialTab: 'realized' | 'pending' | 'todo' }) {
  const [activeTab, setActiveTab] = useState<'realized' | 'pending' | 'todo'>(initialTab);

  const tabs = [
    { key: 'realized' as const, label: 'Realizados', items: data.worksRealized, field: 'worksRealized' as const },
    { key: 'todo' as const, label: 'A realizar', items: data.worksTodo, field: 'worksTodo' as const },
    { key: 'pending' as const, label: 'Pendientes', items: data.worksPending, field: 'worksPending' as const },
  ];

  const active = tabs.find(t => t.key === activeTab)!;

  return (
    <div className="space-y-6">
      <SectionHeader icon="🔧" title="Trabajos" subtitle="Detalle de trabajos eléctricos realizados, por realizar y pendientes" />

      <div className="flex gap-1 bg-slate-200 rounded-xl p-1">
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
              activeTab === t.key ? 'bg-white text-primary shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
            {t.items.length > 0 && (
              <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-xs ${activeTab === t.key ? 'bg-primary text-white' : 'bg-slate-300 text-slate-600'}`}>
                {t.items.length}
              </span>
            )}
          </button>
        ))}
      </div>

      <Card>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Trabajos {active.label.toLowerCase()}</p>
        </div>
        <BulletEditor
          items={active.items}
          onChange={items => update({ [active.field]: items })}
          placeholder={`Agregar trabajo ${active.label.toLowerCase()}...`}
          groups={['Empalme', 'Alimentador y subalimentador', 'Tableros', 'Circuitos', 'Puesta a tierra']}
          suggestions={WORKS_SUGGESTIONS}
        />
      </Card>
    </div>
  );
}

// ─── Step 5: Esquema y Cálculos ──────────────────────────────────────────────

function Step5Schema({ data, update }: { data: WizardData; update: (p: Partial<WizardData>) => void }) {
  const schemaRef = useRef<HTMLInputElement>(null);
  const calcRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-6">
      <SectionHeader icon="⚡" title="Esquema y cálculos" subtitle="Esquema unilineal y cálculo justificativo de cargas" />

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Esquema unilineal</p>
        <p className="text-xs text-slate-400 mb-3">Diagrama unifilar de la instalación eléctrica.</p>
        <UploadZone
          url={data.schemaUrl}
          onUpload={url => update({ schemaUrl: url })}
          onClear={() => update({ schemaUrl: '' })}
          inputRef={schemaRef}
          label="Subir esquema unilineal"
          hint="Foto del diagrama o imagen exportada"
        />
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Cálculo justificativo de cargas</p>
        <p className="text-xs text-slate-400 mb-3">Tabla de demanda máxima y dimensionamiento de conductores.</p>
        <UploadZone
          url={data.calcUrl}
          onUpload={url => update({ calcUrl: url })}
          onClear={() => update({ calcUrl: '' })}
          inputRef={calcRef}
          label="Subir cálculo de cargas"
          hint="Imagen o tabla de cálculo"
        />
      </Card>

      <EditableLoadTable />
    </div>
  );
}

// ─── Editable Load Table ─────────────────────────────────────────────────────

interface LoadRow { id: string; name: string; p: string; fp: string; }

function EditableLoadTable() {
  const [rows, setRows] = useState<LoadRow[]>([
    { id: '1', name: 'Alumbrado general', p: '800', fp: '1.00' },
    { id: '2', name: 'Tomacorrientes', p: '3000', fp: '0.85' },
    { id: '3', name: 'Climatización', p: '2200', fp: '0.90' },
    { id: '4', name: 'Cocina', p: '4800', fp: '1.00' },
  ]);

  const computeI = (p: string, fp: string) => {
    const pNum = parseFloat(p);
    const fpNum = parseFloat(fp);
    if (!pNum || !fpNum) return '—';
    return (pNum / (220 * fpNum)).toFixed(1);
  };

  const totalP = rows.reduce((s, r) => s + (parseFloat(r.p) || 0), 0);
  const totalI = rows.reduce((s, r) => s + (parseFloat(computeI(r.p, r.fp)) || 0), 0);

  const update = (id: string, field: keyof LoadRow, value: string) =>
    setRows(rs => rs.map(r => r.id === id ? { ...r, [field]: value } : r));

  const addRow = () => setRows(rs => [...rs, { id: String(Date.now()), name: 'Nuevo circuito', p: '0', fp: '1.00' }]);
  const removeRow = (id: string) => setRows(rs => rs.filter(r => r.id !== id));

  const cellInput = 'w-full text-xs text-right font-mono bg-transparent outline-none focus:bg-white focus:ring-1 focus:ring-primary/20 rounded px-1 py-0.5';

  return (
    <Card>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Resumen de cargas</p>
        <button onClick={addRow} className="text-xs text-primary hover:text-primary-light font-semibold flex items-center gap-1">
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          Agregar fila
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="text-left py-2 pr-2 text-slate-500 font-semibold w-1/2">Circuito</th>
              <th className="text-right py-2 pr-2 text-slate-500 font-semibold">P (W)</th>
              <th className="text-right py-2 pr-2 text-slate-500 font-semibold">Fp</th>
              <th className="text-right py-2 pr-2 text-slate-500 font-semibold">I (A)</th>
              <th className="w-5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(row => (
              <tr key={row.id} className="group hover:bg-slate-50">
                <td className="py-1.5 pr-2">
                  <input value={row.name} onChange={e => update(row.id, 'name', e.target.value)}
                    className="w-full text-xs bg-transparent outline-none focus:bg-white focus:ring-1 focus:ring-primary/20 rounded px-1 py-0.5 text-slate-700" />
                </td>
                <td className="py-1.5 pr-2">
                  <input value={row.p} onChange={e => update(row.id, 'p', e.target.value)}
                    className={cellInput} />
                </td>
                <td className="py-1.5 pr-2">
                  <input value={row.fp} onChange={e => update(row.id, 'fp', e.target.value)}
                    className={cellInput} />
                </td>
                <td className="py-1.5 pr-2 text-right font-mono font-semibold text-primary">
                  {computeI(row.p, row.fp)}
                </td>
                <td className="py-1.5">
                  <button onClick={() => removeRow(row.id)}
                    className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-danger transition-all">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200 bg-primary-surface/30">
              <td className="py-2 pr-2 text-xs font-bold text-primary">TOTAL</td>
              <td className="py-2 pr-2 text-right font-mono font-bold text-primary">
                {totalP.toLocaleString('es-CL')}
              </td>
              <td className="py-2 pr-2 text-right font-mono text-slate-400">—</td>
              <td className="py-2 pr-2 text-right font-mono font-bold text-primary">{totalI.toFixed(1)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs text-slate-400 mt-2">Tensión de cálculo: 220V monofásico · I = P / (V × Fp)</p>
    </Card>
  );
}

// ─── Step 6: Pruebas y Ensayos ───────────────────────────────────────────────

function Step6Tests({ data, update }: { data: WizardData; update: (p: Partial<WizardData>) => void }) {
  const updateTest = (t: TestResult) => {
    update({ tests: data.tests.map(x => x.id === t.id ? t : x) });
  };

  const passed = data.tests.filter(t => t.status === 'cumple').length;
  const failed = data.tests.filter(t => t.status === 'no_cumple').length;

  return (
    <div className="space-y-6">
      <SectionHeader icon="🧪" title="Pruebas y ensayos" subtitle="Ensayos eléctricos conforme RIC N°1 y DS 8/2019" />

      {/* Summary bar */}
      <div className="flex items-center gap-3 bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden flex">
          <div className="bg-success h-full transition-all" style={{ width: `${(passed / data.tests.length) * 100}%` }} />
          <div className="bg-danger h-full transition-all" style={{ width: `${(failed / data.tests.length) * 100}%` }} />
        </div>
        <div className="flex items-center gap-3 shrink-0 text-xs font-semibold">
          <span className="text-success">{passed} cumple</span>
          {failed > 0 && <span className="text-danger">{failed} no cumple</span>}
          <span className="text-slate-400">{data.tests.length - passed - failed} pend.</span>
        </div>
      </div>

      <div className="space-y-3">
        {data.tests.map(test => (
          <TestResultRow key={test.id} test={test} onChange={updateTest} />
        ))}
      </div>

      <div className="bg-primary-surface border border-primary/15 rounded-xl p-4 flex gap-3">
        <svg className="w-4 h-4 text-primary shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        <p className="text-xs text-primary-light leading-relaxed">
          Haz clic en "Metodología" para revisar o editar el texto normativo de cada ensayo. Los valores ingresados aparecerán en el informe exportado.
        </p>
      </div>
    </div>
  );
}

// ─── Step 7: Informe Fotográfico ─────────────────────────────────────────────

function Step7Photos({ data, update }: { data: WizardData; update: (p: Partial<WizardData>) => void }) {
  const [cols, setCols] = useState<1 | 2 | 4>(2);

  const addPhotos = (files: File[]) => {
    const newPhotos: PhotoItem[] = files.map((file, index) => ({
      id: `ph-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
      url: URL.createObjectURL(file),
      caption: '',
      order: data.photos.length + index,
    }));
    if (newPhotos.length) update({ photos: [...data.photos, ...newPhotos] });
  };

  const addPhoto = (file: File) => {
    addPhotos([file]);
  };

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const images = Array.from(event.clipboardData?.items ?? [])
        .filter(item => item.type.startsWith('image/'))
        .map(item => item.getAsFile())
        .filter((file): file is File => Boolean(file));
      if (!images.length) return;
      event.preventDefault();
      addPhotos(images);
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [data.photos]);

  const updateCaption = (id: string, caption: string) => {
    update({ photos: data.photos.map(p => p.id === id ? { ...p, caption } : p) });
  };

  const removePhoto = (id: string) => {
    update({ photos: data.photos.filter(p => p.id !== id) });
  };

  return (
    <div className="space-y-5">
      <SectionHeader icon="📷" title="Informe fotográfico" subtitle="Grilla de fotos con rótulos en mayúsculas" />

      {/* Controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <p className="text-xs text-slate-500 font-medium">{data.photos.length} foto{data.photos.length !== 1 ? 's' : ''}</p>
          {data.photos.length > 0 && (
            <span className="text-xs bg-success-surface text-success px-2 py-0.5 rounded-full font-medium border border-success/20">
              {data.photos.filter(p => p.caption).length}/{data.photos.length} con rótulo
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5">
          {([1, 2, 4] as const).map(c => (
            <button
              key={c}
              onClick={() => setCols(c)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-all ${
                cols === c ? 'bg-primary text-white shadow-sm' : 'text-slate-400 hover:text-primary'
              }`}
            >
              {c === 1 ? '1×' : c === 2 ? '2×' : '4×'}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      <div className={`grid gap-3 ${cols === 1 ? 'grid-cols-1' : cols === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
        {data.photos.map((photo, i) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            index={i}
            onAdd={addPhoto}
            onCaptionChange={updateCaption}
            onRemove={removePhoto}
          />
        ))}

        {/* Add slot */}
        <PhotoCard
          index={data.photos.length}
          onAdd={addPhoto}
          onCaptionChange={() => {}}
          onRemove={() => {}}
        />
      </div>

      {data.photos.length === 0 && (
        <div className="text-center py-4 text-slate-400 text-xs">
          Las fotos aparecerán aquí. Toca el área de arriba para capturar.
        </div>
      )}

      {/* Tips */}
      <div className="bg-accent/10 border border-accent/20 rounded-xl p-4 flex gap-3">
        <svg className="w-4 h-4 text-accent-dark shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
        </svg>
        <div>
          <p className="text-xs font-semibold text-accent-dark mb-0.5">Rótulos en mayúsculas</p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Ej: "TABLERO DE HABITACIONES / CAMBIO DE ALIMENTADORES" · "SISTEMA PUESTA A TIERRA EN CÁMARA DE REGISTRO"
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Step 8: Revisión Final ──────────────────────────────────────────────────

function Step8Review({ data, reportType, onGoToStep }: { data: WizardData; reportType: ReportType; onGoToStep: (s: number) => void }) {
  // Template-aware completeness checks
  const baseFields = [
    { label: 'Nombre del proyecto', ok: !!data.projectName },
    { label: 'Dirección', ok: !!data.address },
    { label: 'Cliente', ok: !!data.client },
    { label: 'Fotos', ok: data.photos.length > 0 },
    { label: 'Rótulos de fotos', ok: data.photos.length > 0 && data.photos.every(p => p.caption) },
  ];
  const normFields = reportType !== 'imagenes' ? [
    { label: 'Normativa seleccionada', ok: data.norms.length > 0 },
    { label: 'Observaciones de inspección', ok: data.observations.length > 0 },
  ] : [];
  const testFields = reportType === 'verificacion' ? [
    { label: 'Pruebas y ensayos', ok: data.tests.some(t => t.status !== 'pendiente') },
  ] : [];
  const completedFields = [...baseFields, ...normFields, ...testFields];

  // Template-aware step jump map
  const jumpSteps: Record<ReportType, { step: number; label: string }[]> = {
    verificacion: [
      { step: 1, label: 'Datos' }, { step: 2, label: 'Normas' }, { step: 3, label: 'Inspección' },
      { step: 4, label: 'Trabajos' }, { step: 5, label: 'Esquema' }, { step: 6, label: 'Ensayos' }, { step: 7, label: 'Fotos' },
    ],
    inicial: [
      { step: 1, label: 'Datos' }, { step: 2, label: 'Normas' }, { step: 3, label: 'Inspección' },
      { step: 4, label: 'Trabajos' }, { step: 5, label: 'Esquema' }, { step: 6, label: 'Fotos' },
    ],
    imagenes: [
      { step: 1, label: 'Datos' }, { step: 2, label: 'Fotos' },
    ],
  };

  const complete = completedFields.filter(f => f.ok).length;
  const total = completedFields.length;

  return (
    <div className="space-y-6">
      <SectionHeader icon="✅" title="Revisión final" subtitle="Verifica el contenido antes de exportar" />

      {/* Completeness */}
      <Card>
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-bold text-slate-800">Completitud del informe</p>
          <span className={`text-sm font-bold ${complete === total ? 'text-success' : 'text-warning'}`}>
            {complete}/{total}
          </span>
        </div>
        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-4">
          <div
            className={`h-full rounded-full transition-all ${complete === total ? 'bg-success' : 'bg-accent'}`}
            style={{ width: `${(complete / total) * 100}%` }}
          />
        </div>
        <div className="space-y-2">
          {completedFields.map((f, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${f.ok ? 'bg-success' : 'bg-slate-200'}`}>
                {f.ok ? (
                  <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                ) : (
                  <div className="w-1.5 h-1.5 bg-slate-400 rounded-full" />
                )}
              </div>
              <span className={`text-xs ${f.ok ? 'text-slate-700' : 'text-slate-400'}`}>{f.label}</span>
              {!f.ok && <span className="text-xs text-warning font-medium ml-auto">Pendiente</span>}
            </div>
          ))}
        </div>
      </Card>

      {/* Document preview */}
      <div>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Vista previa del documento</p>
        <div className="bg-white border border-slate-300 rounded-2xl overflow-hidden shadow-sm">
          {/* Simulated A4 page header */}
          <div className="bg-primary px-6 py-4 text-white">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-mono text-primary-surface/60 uppercase tracking-widest mb-1">Informe de {reportType === 'verificacion' ? 'Verificación Eléctrica' : reportType === 'inicial' ? 'Verificación Inicial' : 'Imágenes'}</p>
                <p className="font-bold text-lg leading-snug">{data.projectName || 'Nombre del proyecto'}</p>
              </div>
              <div className="w-10 h-10 bg-accent rounded-lg flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 text-primary-dark" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
                </svg>
              </div>
            </div>
          </div>

          <div className="px-6 py-5 space-y-4">
            <div className="grid grid-cols-2 gap-4 text-xs border-b border-slate-100 pb-4">
              <div>
                <p className="text-slate-400 mb-0.5">Dirección</p>
                <p className="font-medium text-slate-700">{data.address || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400 mb-0.5">Cliente</p>
                <p className="font-medium text-slate-700">{data.client || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400 mb-0.5">Fecha</p>
                <p className="font-medium font-mono text-slate-700">{data.date || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400 mb-0.5">Normativa</p>
                <p className="font-medium text-slate-700">{data.norms.slice(0, 2).join(', ') || '—'}</p>
              </div>
            </div>

            {/* Test results summary */}
            {data.tests.some(t => t.status !== 'pendiente') && (
              <div>
                <p className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">IV. PRUEBAS Y ENSAYOS</p>
                <div className="space-y-1.5">
                  {data.tests.map(t => (
                    <div key={t.id} className="flex items-center justify-between text-xs">
                      <span className="text-slate-600">{t.label}</span>
                      <div className="flex items-center gap-2">
                        {t.value && <span className="font-mono text-slate-700">{t.value} {t.unit}</span>}
                        <span className={`px-1.5 py-0.5 rounded font-semibold text-xs ${
                          t.status === 'cumple' ? 'bg-success-surface text-success' :
                          t.status === 'no_cumple' ? 'bg-danger-surface text-danger' :
                          'bg-slate-100 text-slate-400'
                        }`}>
                          {t.status === 'cumple' ? 'CUMPLE' : t.status === 'no_cumple' ? 'NO CUMPLE' : '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Photo grid preview */}
            {data.photos.length > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">INFORME FOTOGRÁFICO</p>
                <div className="grid grid-cols-2 gap-2">
                  {data.photos.slice(0, 4).map((p, i) => (
                    <div key={p.id} className="rounded overflow-hidden border border-slate-200">
                      <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                        <img src={p.url} alt={p.caption} className="w-full h-full object-cover" />
                      </div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-700 px-1.5 py-1 truncate">{p.caption || '—'}</p>
                    </div>
                  ))}
                </div>
                {data.photos.length > 4 && <p className="text-xs text-slate-400 mt-2 text-center">+{data.photos.length - 4} fotos más</p>}
              </div>
            )}

            {/* Page footer */}
            <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-xs text-slate-400 font-mono">
              <span>Instalador Eléctrico · Clase D</span>
              <span>REV. 00 — {new Date(data.date).toLocaleDateString('es-CL')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick-jump to steps — template-aware */}
      <div>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Editar sección</p>
        <div className="flex flex-wrap gap-2">
          {jumpSteps[reportType].map(s => (
            <button
              key={s.step}
              onClick={() => onGoToStep(s.step)}
              className="px-3 py-1.5 text-xs font-semibold text-primary bg-primary-surface border border-primary/20 rounded-lg hover:bg-primary hover:text-white transition-colors"
            >
              ← {s.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Shared primitives ───────────────────────────────────────────────────────

function SectionHeader({ icon, title, subtitle }: { icon: string; title: string; subtitle: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-10 h-10 bg-primary-surface rounded-xl flex items-center justify-center text-xl shrink-0">{icon}</div>
      <div>
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}

function Card({ children, onPaste }: { children: React.ReactNode; onPaste?: React.ClipboardEventHandler<HTMLDivElement> }) {
  return <div onPaste={onPaste} tabIndex={onPaste ? 0 : undefined} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">{children}</div>;
}

function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">{label}</label>
      {children}
    </div>
  );
}

const inputClass = 'w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary/50 focus:bg-white focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300';

function UploadZone({ url, onUpload, onClear, inputRef, label, hint }: {
  url: string;
  onUpload: (url: string) => void;
  onClear: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  label: string;
  hint: string;
}) {
  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const image = Array.from(event.clipboardData.items).find(item => item.type.startsWith('image/'))?.getAsFile();
    if (!image) return;
    event.preventDefault();
    onUpload(URL.createObjectURL(image));
  };

  if (url) {
    return (
      <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-video">
        <img src={url} alt="Uploaded" className="w-full h-full object-contain bg-slate-50" />
        <button onClick={onClear} className="absolute top-2 right-2 w-7 h-7 bg-danger/90 text-white rounded-full flex items-center justify-center hover:bg-danger">
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    );
  }
  return (
      <div
        tabIndex={0}
        onPaste={handlePaste}
      onClick={() => inputRef.current?.click()}
      className="aspect-video border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-primary-surface/20 transition-all"
    >
      <svg className="w-8 h-8 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
      <div className="text-center">
        <p className="text-sm font-semibold text-slate-500">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{hint}</p>
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) onUpload(URL.createObjectURL(f)); }} />
    </div>
  );
}
