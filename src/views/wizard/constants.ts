import { Instrument, ReportType, TestType, VoltageLevel } from '../../types';

export const DEFAULT_INSTRUMENTS: Instrument[] = [
  { id: 'i1', name: 'Comprobador multifunción', model: 'Metrel MI 3102H', selected: true, calibrationDate: '' },
  { id: 'i2', name: 'Medidor de resistencia de aislación', model: 'Fluke 1507', selected: true, calibrationDate: '' },
  { id: 'i3', name: 'Telurímetro', model: 'Fluke 1625-2', selected: true, calibrationDate: '' },
  { id: 'i4', name: 'Luxómetro', model: '', selected: false, calibrationDate: '' },
  { id: 'i5', name: 'Pinza amperimétrica', model: 'Fluke 376', selected: false, calibrationDate: '' },
  { id: 'i6', name: 'Multímetro', model: 'Fluke 87V', selected: false, calibrationDate: '' },
];

export const ALL_NORMS = [
  ...Array.from({ length: 19 }, (_, index) => `RIC N°${index + 1}`),
  'DS 8/2019', 'NCh Elec 4/2003', 'NCh 1552', 'Código Eléctrico',
];
export const RIC_NORMS = ALL_NORMS.filter(norm => norm.startsWith('RIC'));
export const COMPLEMENTARY_NORMS = ALL_NORMS.filter(norm => !norm.startsWith('RIC'));
export const RECOMMENDED_NORMS: Record<ReportType, string[]> = {
  verificacion: ['DS 8/2019', 'RIC N°18', 'RIC N°19'],
  inicial: ['DS 8/2019', 'RIC N°1', 'RIC N°2', 'RIC N°3', 'RIC N°4', 'RIC N°5', 'RIC N°6', 'RIC N°10'],
  imagenes: ['DS 8/2019'],
};
export const VOLTAGE_LEVELS: VoltageLevel[] = ['Baja tensión', 'Media tensión', 'Alta tensión'];
export const INSTALLATION_TYPES = ['Casa habitación', 'Edificio residencial', 'Edificio de oficinas', 'Local comercial', 'Industrial', 'Centro de salud', 'Establecimiento educacional', 'Bodega', 'Otro'];
export const SUPPLY_TYPES = ['Monofásico 220 V', 'Trifásico 380 V', 'Monofásico aéreo', 'Monofásico subterráneo', 'Trifásico aéreo', 'Trifásico subterráneo'];
export const WORK_GROUPS = ['Empalme', 'Alimentador y subalimentador', 'Tableros', 'Circuitos', 'Protecciones', 'Puesta a tierra', 'Emergencia'];

export const WORKS_SUGGESTIONS = [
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

export const PHOTO_CAPTIONS = [
  'FACHADA PRINCIPAL', 'EMPALME Y EQUIPO DE MEDIDA', 'TABLERO GENERAL', 'TABLERO DE DISTRIBUCIÓN', 'INTERIOR DE TABLERO / CONEXIONES',
  'SISTEMA DE PUESTA A TIERRA EN CÁMARA DE REGISTRO', 'MEDICIÓN DE PUESTA A TIERRA', 'MEDICIÓN DE AISLACIÓN', 'ENSAYO DE DIFERENCIAL',
  'CANALIZACIONES', 'ROTULACIÓN DE CIRCUITOS', 'ILUMINACIÓN DE EMERGENCIA',
];

export const TEST_METHODS: Record<TestType, string> = {
  continuidad: 'Ensayo con fuente de 4 V a 24 V en vacío, intensidad mínima 0,2 A, sobre conductores de protección y equipotenciales.',
  aislacion: 'Medición entre fases, fase-neutro, fase-tierra y neutro-tierra con tensión de ensayo de 500 V c.c. (RIC N°19).',
  tierra: 'Método de caída de potencial con configuración de tres electrodos (electrodo P al 62 % de la distancia C).',
  bucle: 'Medición de impedancia del bucle de falla para verificar la desconexión automática de la alimentación (RIC N°05).',
  diferencial: 'Ensayo de disparo de protectores diferenciales a IΔn = 30 mA, tiempo máximo 300 ms.',
};

export const TOTAL_STEPS_BY_TYPE: Record<ReportType, number> = { verificacion: 8, inicial: 7, imagenes: 3 };

export const STEP_TITLES: Record<ReportType, string[]> = {
  verificacion: ['Datos generales', 'Normas e instrumentos', 'Inspección inicial', 'Trabajos', 'Cuadro de cargas', 'Pruebas y ensayos', 'Informe fotográfico', 'Revisión final'],
  inicial: ['Datos generales', 'Normas e instrumentos', 'Observaciones', 'Trabajos pendientes', 'Cuadro de cargas', 'Informe fotográfico', 'Revisión final'],
  imagenes: ['Datos generales', 'Informe fotográfico', 'Revisión final'],
};

export const DEFAULT_OBJECTIVES: Record<ReportType, string> = {
  verificacion: 'Verificar el estado de la instalación eléctrica existente, dejar constancia de los trabajos ejecutados y de los ensayos realizados conforme a la normativa vigente de la SEC.',
  inicial: 'Documentar el levantamiento inicial de la instalación eléctrica, identificar las desviaciones respecto de la normativa vigente y definir los trabajos necesarios para su normalización.',
  imagenes: 'Registrar mediante fotografías el estado y las condiciones visibles de la instalación eléctrica.',
};

export const DEFAULT_SCOPES: Record<ReportType, string> = {
  verificacion: 'Comprende la inspección visual, revisión de tableros y circuitos accesibles, registro fotográfico y pruebas indicadas en este informe. Se excluyen elementos que no pudieron ser inspeccionados.',
  inicial: 'Comprende el levantamiento de los antecedentes generales, normativa aplicable, observaciones visibles, trabajos pendientes y registro fotográfico de la instalación.',
  imagenes: 'Comprende únicamente el registro fotográfico y la descripción de los elementos visibles incluidos en este informe.',
};
