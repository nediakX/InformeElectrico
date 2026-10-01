import { uid } from './uid';
import { BulletItem, LoadCircuit, Severity, TestResult, TestType } from '../types';

// ─── Cuadro de cargas ───────────────────────────────────────────────────────
// Valores referenciales para conductores de cobre en ducto (NCh Elec 4/2003,
// tabla 8.7a, grupo A). El instalador siempre puede sobrescribir la sugerencia.

export const CONDUCTOR_AMPACITY: { mm2: number; amps: number }[] = [
  { mm2: 1.5, amps: 15 },
  { mm2: 2.5, amps: 20 },
  { mm2: 4, amps: 25 },
  { mm2: 6, amps: 33 },
  { mm2: 10, amps: 45 },
  { mm2: 16, amps: 61 },
  { mm2: 25, amps: 83 },
  { mm2: 35, amps: 103 },
  { mm2: 50, amps: 132 },
  { mm2: 70, amps: 164 },
  { mm2: 95, amps: 197 },
  { mm2: 120, amps: 235 },
];

export const BREAKER_SIZES = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250];

export const VOLTAGE_MONO = 220;
export const VOLTAGE_TRI = 380;
export const MAX_VOLTAGE_DROP_PCT = 3;
const COPPER_RESISTIVITY = 0.018; // Ω·mm²/m

export interface CircuitResult {
  currentA: number | null;
  suggestedProtectionA: number | null;
  suggestedConductorMm2: number | null;
  protectionA: number | null;
  conductorMm2: number | null;
  voltageDropPct: number | null;
  /** Problemas detectados con la selección final (protección vs conductor, caída de tensión). */
  warnings: string[];
}

export const toNumber = (value: string | number | undefined | null): number => {
  if (typeof value === 'number') return value;
  if (!value) return NaN;
  return Number(String(value).replace(/\s/g, '').replace(',', '.'));
};

export function designCurrent(powerW: number, powerFactor: number, phase: LoadCircuit['phase']): number | null {
  if (!(powerW > 0) || !(powerFactor > 0) || powerFactor > 1) return null;
  return phase === 'tri'
    ? powerW / (Math.sqrt(3) * VOLTAGE_TRI * powerFactor)
    : powerW / (VOLTAGE_MONO * powerFactor);
}

export function voltageDropPct(currentA: number, lengthM: number, sectionMm2: number, phase: LoadCircuit['phase']): number | null {
  if (!(currentA > 0) || !(lengthM > 0) || !(sectionMm2 > 0)) return null;
  const k = phase === 'tri' ? Math.sqrt(3) : 2;
  const voltage = phase === 'tri' ? VOLTAGE_TRI : VOLTAGE_MONO;
  return ((k * lengthM * currentA * COPPER_RESISTIVITY) / sectionMm2 / voltage) * 100;
}

function ampacityOf(mm2: number): number | null {
  return CONDUCTOR_AMPACITY.find(c => c.mm2 === mm2)?.amps ?? null;
}

/**
 * Criterio: Ib ≤ In ≤ Iz y ΔV ≤ 3 %.
 * Se elige la menor protección normalizada ≥ Ib, luego el menor conductor con Iz ≥ In
 * y, si la caída de tensión supera el límite, se aumenta la sección.
 */
export function evaluateCircuit(circuit: LoadCircuit): CircuitResult {
  const current = designCurrent(toNumber(circuit.powerW), toNumber(circuit.powerFactor), circuit.phase);
  const warnings: string[] = [];
  if (current === null) {
    return { currentA: null, suggestedProtectionA: null, suggestedConductorMm2: null, protectionA: null, conductorMm2: null, voltageDropPct: null, warnings };
  }

  const suggestedProtection = BREAKER_SIZES.find(size => size >= current) ?? null;
  const length = toNumber(circuit.lengthM);
  let suggestedConductor: number | null = null;
  if (suggestedProtection !== null) {
    for (const option of CONDUCTOR_AMPACITY) {
      if (option.amps < suggestedProtection) continue;
      const drop = voltageDropPct(current, length, option.mm2, circuit.phase);
      if (drop === null || drop <= MAX_VOLTAGE_DROP_PCT) { suggestedConductor = option.mm2; break; }
    }
  }

  const chosenProtection = toNumber(circuit.protectionA) > 0 ? toNumber(circuit.protectionA) : suggestedProtection;
  const chosenConductor = toNumber(circuit.conductorMm2) > 0 ? toNumber(circuit.conductorMm2) : suggestedConductor;
  const drop = chosenConductor ? voltageDropPct(current, length, chosenConductor, circuit.phase) : null;

  if (suggestedProtection === null) warnings.push('Corriente sobre 250 A: requiere estudio específico.');
  if (chosenProtection !== null && chosenProtection < current) warnings.push(`Protección ${chosenProtection} A menor que la corriente de diseño.`);
  if (chosenConductor !== null && chosenProtection !== null) {
    const iz = ampacityOf(chosenConductor);
    if (iz !== null && iz < chosenProtection) warnings.push(`Conductor ${formatMm2(chosenConductor)} mm² (${iz} A) no protegido por ${chosenProtection} A.`);
  }
  if (drop !== null && drop > MAX_VOLTAGE_DROP_PCT) warnings.push(`Caída de tensión ${drop.toFixed(2)} % supera el ${MAX_VOLTAGE_DROP_PCT} %.`);

  return {
    currentA: current,
    suggestedProtectionA: suggestedProtection,
    suggestedConductorMm2: suggestedConductor,
    protectionA: chosenProtection,
    conductorMm2: chosenConductor,
    voltageDropPct: drop,
    warnings,
  };
}

export function formatMm2(value: number): string {
  return String(value).replace('.', ',');
}

export function summarizeLoads(circuits: LoadCircuit[]) {
  const totalW = circuits.reduce((sum, c) => sum + (toNumber(c.powerW) || 0), 0);
  const results = circuits.map(evaluateCircuit);
  const issues = results.reduce((sum, r) => sum + r.warnings.length, 0);
  return { totalW, totalKw: totalW / 1000, results, issues };
}

export function newLoadCircuit(partial: Partial<LoadCircuit> = {}): LoadCircuit {
  return {
    id: `lc-${uid().slice(0, 8)}`,
    name: 'Nuevo circuito',
    powerW: '',
    powerFactor: '1',
    phase: 'mono',
    lengthM: '',
    conductorMm2: '',
    protectionA: '',
    ...partial,
  };
}

export const DEFAULT_LOAD_CIRCUITS = (): LoadCircuit[] => [
  newLoadCircuit({ name: 'C1 Alumbrado', powerW: '800', powerFactor: '1', lengthM: '25' }),
  newLoadCircuit({ name: 'C2 Enchufes', powerW: '2000', powerFactor: '0.9', lengthM: '20' }),
  newLoadCircuit({ name: 'C3 Enchufes cocina', powerW: '3000', powerFactor: '0.95', lengthM: '15' }),
];

// ─── Ensayos ────────────────────────────────────────────────────────────────

export interface TestCriterion {
  comparator: '<=' | '>=';
  limit: number;
  unit: string;
  label: string;
}

/** Criterios de aceptación referenciales (editables en cada ensayo). */
export const TEST_CRITERIA: Record<TestType, TestCriterion> = {
  continuidad: { comparator: '<=', limit: 1, unit: 'Ω', label: '≤ 1 Ω' },
  aislacion: { comparator: '>=', limit: 1, unit: 'MΩ', label: '≥ 1 MΩ (ensayo 500 V c.c.)' },
  tierra: { comparator: '<=', limit: 25, unit: 'Ω', label: '≤ 25 Ω' },
  bucle: { comparator: '<=', limit: 200, unit: 'mΩ', label: '≤ 200 mΩ' },
  diferencial: { comparator: '<=', limit: 300, unit: 'ms', label: '≤ 300 ms a IΔn' },
};

/** Devuelve el estado según el valor medido; `null` si el valor no es numérico. */
export function evaluateTest(type: TestType, value: string): TestResult['status'] | null {
  const criterion = TEST_CRITERIA[type];
  const measured = toNumber(value);
  if (!criterion || Number.isNaN(measured)) return null;
  const ok = criterion.comparator === '<=' ? measured <= criterion.limit : measured >= criterion.limit;
  return ok ? 'cumple' : 'no_cumple';
}

// ─── Catálogo de observaciones frecuentes ───────────────────────────────────

export interface ObservationTemplate {
  group: string;
  text: string;
  norm: string;
  severity: Severity;
  /** Trabajo correctivo sugerido para levantar la observación. */
  fix: string;
}

export const OBSERVATION_GROUPS = ['Empalme', 'Alimentador y subalimentador', 'Tableros', 'Circuitos', 'Protecciones', 'Puesta a tierra', 'Emergencia'];

export const OBSERVATION_CATALOG: ObservationTemplate[] = [
  { group: 'Empalme', text: 'Empalme ubicado fuera del radio de 15 m medido desde el acceso principal a la propiedad.', norm: 'RIC N°01, 7.2', severity: 'Media', fix: 'Coordinar con la distribuidora la reubicación del empalme dentro del radio exigido.' },
  { group: 'Empalme', text: 'Ducto del alimentador entre equipo de medida y primer tablero inferior a 52 mm o sin holgura para ampliar la sección en 100 %.', norm: 'RIC N°01, 7.15', severity: 'Media', fix: 'Reemplazar canalización del alimentador por ducto de diámetro ≥ 52 mm.' },
  { group: 'Alimentador y subalimentador', text: 'Alimentadores a tableros de distribución con sección inferior a la requerida por la demanda (ej. 2,5 mm² donde corresponde 4 mm²).', norm: 'RIC N°03', severity: 'Alta', fix: 'Reemplazar alimentadores por conductores de sección según cuadro de cargas.' },
  { group: 'Alimentador y subalimentador', text: 'Conductores sin código de colores o con aislación dañada, reseca o con cobre expuesto.', norm: 'RIC N°04', severity: 'Media', fix: 'Reemplazar conductores dañados respetando el código de colores.' },
  { group: 'Alimentador y subalimentador', text: 'Canalizaciones quebradas, deformadas o sin fijación suficiente.', norm: 'RIC N°04', severity: 'Media', fix: 'Reponer y fijar canalizaciones dañadas.' },
  { group: 'Alimentador y subalimentador', text: 'Uniones de conductores realizadas fuera de cajas de derivación o sin aislación adecuada.', norm: 'RIC N°04', severity: 'Media', fix: 'Rehacer uniones dentro de cajas de derivación con conectores certificados.' },
  { group: 'Tableros', text: 'Tablero sin tapa o cubierta cubre-equipos, con partes energizadas accesibles.', norm: 'RIC N°02', severity: 'Alta', fix: 'Instalar tapa y cubierta cubre-equipos certificada en el tablero.' },
  { group: 'Tableros', text: 'Circuitos del tablero sin identificación o con rotulación ilegible.', norm: 'RIC N°02', severity: 'Baja', fix: 'Rotular circuitos del tablero con etiquetas permanentes.' },
  { group: 'Tableros', text: 'Barras repartidoras y bornes sin terminales de conexión (ferrules).', norm: 'RIC N°02', severity: 'Media', fix: 'Instalar terminales de conexión (ferrules) en todas las conexiones del tablero.' },
  { group: 'Tableros', text: 'Tablero instalado junto a red húmeda sin respetar distancias mínimas.', norm: 'RIC N°02', severity: 'Alta', fix: 'Trasladar el tablero a una ubicación que respete las distancias a redes húmedas.' },
  { group: 'Tableros', text: 'Conexiones sueltas, recalentadas o con signos de carbonización.', norm: 'RIC N°02', severity: 'Alta', fix: 'Reapretar o rehacer conexiones y reemplazar elementos dañados por temperatura.' },
  { group: 'Protecciones', text: 'Protecciones termomagnéticas sobredimensionadas para la sección del conductor que protegen.', norm: 'RIC N°05', severity: 'Alta', fix: 'Ajustar protecciones termomagnéticas a la capacidad de cada conductor.' },
  { group: 'Protecciones', text: 'Circuitos de enchufes y alumbrado sin protección diferencial.', norm: 'RIC N°05', severity: 'Alta', fix: 'Instalar protección diferencial de 30 mA en circuitos de enchufes y alumbrado.' },
  { group: 'Protecciones', text: 'Protector diferencial que no opera al realizar el ensayo de disparo.', norm: 'RIC N°05', severity: 'Alta', fix: 'Reemplazar protector diferencial defectuoso y repetir ensayo.' },
  { group: 'Puesta a tierra', text: 'Sistema de puesta a tierra inexistente, interrumpido o con conexión deficiente.', norm: 'RIC N°06', severity: 'Alta', fix: 'Construir sistema de puesta a tierra con electrodo certificado y medir su resistencia.' },
  { group: 'Puesta a tierra', text: 'Artefactos de alumbrado sin conexión al conductor de protección.', norm: 'RIC N°06', severity: 'Alta', fix: 'Conectar artefactos de alumbrado al conductor de protección.' },
  { group: 'Puesta a tierra', text: 'Tomacorrientes sin conductor de protección o con polaridad invertida.', norm: 'RIC N°06', severity: 'Alta', fix: 'Normalizar tomacorrientes con conductor de protección y polaridad correcta.' },
  { group: 'Circuitos', text: 'Circuitos mixtos de alumbrado y enchufes en un mismo circuito.', norm: 'RIC N°10', severity: 'Media', fix: 'Separar circuitos de alumbrado y enchufes según cuadro de cargas.' },
  { group: 'Circuitos', text: 'Cocina y baño sin circuitos independientes.', norm: 'RIC N°10', severity: 'Media', fix: 'Habilitar circuitos independientes para cocina y baño.' },
  { group: 'Circuitos', text: 'Niveles de iluminación insuficientes en recintos (baño, cocina, dormitorios, pasillos).', norm: 'RIC N°10', severity: 'Baja', fix: 'Reforzar iluminación hasta alcanzar los niveles exigidos.' },
  { group: 'Circuitos', text: 'Instalación expuesta a humedad sin envolvente o grado de protección IP adecuado.', norm: 'RIC N°04', severity: 'Media', fix: 'Reemplazar equipos por modelos con grado IP adecuado al recinto.' },
  { group: 'Emergencia', text: 'Ausencia de alumbrado de emergencia en vías de evacuación.', norm: 'RIC N°08', severity: 'Media', fix: 'Instalar equipos autónomos de alumbrado de emergencia en vías de evacuación.' },
];

export function correctiveWorkFor(observation: BulletItem): string {
  const match = OBSERVATION_CATALOG.find(o => o.text === observation.text);
  if (match) return match.fix;
  const text = observation.text.trim().replace(/\.$/, '');
  return `Corregir: ${text.charAt(0).toLowerCase()}${text.slice(1)}.`;
}

export function newBulletId(): string {
  return `b-${uid().slice(0, 8)}`;
}

// ─── Conclusiones automáticas ───────────────────────────────────────────────

export interface ConclusionInput {
  observations: BulletItem[];
  tests: TestResult[];
  worksRealized: BulletItem[];
  worksPending: BulletItem[];
  worksTodo: BulletItem[];
  loadCircuits?: LoadCircuit[];
  installationType?: string;
}

/** Redacta un borrador de conclusiones y recomendaciones a partir de los datos del informe. */
export function generateConclusions(input: ConclusionInput): { conclusions: string; recommendations: string } {
  const bySeverity = (s: Severity) => input.observations.filter(o => o.severity === s).length;
  const high = bySeverity('Alta');
  const measured = input.tests.filter(t => t.status !== 'pendiente');
  const failed = input.tests.filter(t => t.status === 'no_cumple');
  const pending = [...input.worksPending, ...input.worksTodo];
  const loads = input.loadCircuits ? summarizeLoads(input.loadCircuits) : null;

  const parts: string[] = [];
  const subject = input.installationType ? `la instalación eléctrica (${input.installationType.toLowerCase()})` : 'la instalación eléctrica';

  if (input.observations.length) {
    parts.push(`Durante la inspección inicial de ${subject} se registraron ${input.observations.length} observación(es)${high ? `, de las cuales ${high} son de criticidad alta` : ''}, asociadas principalmente a ${topGroups(input.observations)}.`);
  } else {
    parts.push(`Durante la inspección de ${subject} no se registraron observaciones de incumplimiento normativo.`);
  }

  if (input.worksRealized.length) {
    parts.push(`Se ejecutaron ${input.worksRealized.length} trabajo(s) correctivo(s) para levantar las observaciones detectadas.`);
  }

  if (measured.length) {
    parts.push(failed.length
      ? `De ${measured.length} ensayo(s) realizados, ${failed.length} no cumplen el criterio de aceptación (${failed.map(t => t.label.toLowerCase()).join(', ')}).`
      : `Los ${measured.length} ensayo(s) realizados cumplen los criterios de aceptación definidos.`);
  }

  if (loads && loads.totalW > 0) {
    parts.push(`La potencia instalada según el cuadro de cargas es de ${loads.totalKw.toFixed(2).replace('.', ',')} kW${loads.issues ? `, con ${loads.issues} alerta(s) de dimensionamiento por revisar` : ' y los circuitos verifican capacidad de conductor y caída de tensión'}.`);
  }

  const ready = high === 0 && failed.length === 0 && pending.length === 0;
  parts.push(ready
    ? 'En consecuencia, la instalación se encuentra en condiciones de operar en forma segura conforme a la normativa vigente de la SEC.'
    : 'En consecuencia, la instalación requiere completar las acciones indicadas en las recomendaciones antes de considerarse normalizada conforme a la normativa vigente de la SEC.');

  const recs = [
    ...failed.map(t => `Revisar y corregir la condición que origina el resultado no conforme en "${t.label}" y repetir el ensayo.`),
    ...pending.map(w => w.text),
    ...input.observations.filter(o => o.severity === 'Alta' && !input.worksRealized.length).map(o => correctiveWorkFor(o)),
  ];
  const uniqueRecs = Array.from(new Set(recs)).slice(0, 15);
  if (!uniqueRecs.length) uniqueRecs.push('Realizar mantenimiento preventivo anual y conservar los registros de ensayos.');

  return { conclusions: parts.join(' '), recommendations: uniqueRecs.join('\n') };
}

function topGroups(observations: BulletItem[]): string {
  const counts = new Map<string, number>();
  observations.forEach(o => {
    const key = (o.group || 'instalación general').toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  return sorted.length > 1 ? `${sorted.slice(0, -1).join(', ')} y ${sorted[sorted.length - 1]}` : sorted[0];
}
