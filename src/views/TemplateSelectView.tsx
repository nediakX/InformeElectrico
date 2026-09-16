import React from 'react';
import { ReportType } from '../types';

interface Props {
  onSelect: (type: ReportType) => void;
  onBack: () => void;
}

const templates: { type: ReportType; title: string; subtitle: string; description: string; steps: string[]; color: string; icon: React.ReactElement }[] = [
  {
    type: 'verificacion',
    title: 'Informe de Verificación',
    subtitle: 'Completo',
    description: 'Informe técnico completo con generalidades, inspección inicial, trabajos realizados, esquema unilineal, cálculo justificativo y pruebas de ensayo.',
    steps: ['Datos generales', 'Normas e instrumentos', 'Inspección inicial', 'Trabajos', 'Esquema y cálculos', 'Pruebas y ensayos', 'Informe fotográfico', 'Revisión'],
    color: 'from-primary to-primary-light',
    icon: (
      <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/>
        <polyline points="13 2 13 9 20 9"/>
        <line x1="8" y1="13" x2="16" y2="13"/>
        <line x1="8" y1="17" x2="16" y2="17"/>
        <polyline points="10 9 9 9 8 9"/>
      </svg>
    ),
  },
  {
    type: 'inicial',
    title: 'Informe Inicial',
    subtitle: 'Técnico Detallado',
    description: 'Con índice, observaciones normativas citadas artículo por artículo, trabajos pendientes y trabajos a realizar. Ideal para levantamientos de instalaciones existentes.',
    steps: ['Datos generales', 'Normas e instrumentos', 'Inspección inicial', 'Trabajos pendientes', 'Esquema', 'Informe fotográfico', 'Revisión'],
    color: 'from-[#1A4A7A] to-[#2563EB]',
    icon: (
      <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="8" y1="12" x2="16" y2="12"/>
        <line x1="8" y1="16" x2="16" y2="16"/>
        <line x1="8" y1="20" x2="12" y2="20"/>
      </svg>
    ),
  },
  {
    type: 'imagenes',
    title: 'Informe de Imágenes',
    subtitle: 'Fotográfico Puro',
    description: 'Portada, fachada y grilla de fotos con rótulos en mayúsculas. Sin secciones normativas. Perfecto para entregas fotográficas de obras terminadas.',
    steps: ['Datos generales', 'Informe fotográfico', 'Revisión'],
    color: 'from-[#0C4A6E] to-[#0284C7]',
    icon: (
      <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
        <circle cx="8.5" cy="8.5" r="1.5"/>
        <polyline points="21 15 16 10 5 21"/>
      </svg>
    ),
  },
];

export default function TemplateSelectView({ onSelect, onBack }: Props) {
  return (
    <div className="min-h-screen bg-slate-100">
      {/* Header */}
      <div className="bg-primary text-white px-4 py-4 sticky top-0 z-10 shadow-md">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-lg bg-primary-light/50 hover:bg-primary-light flex items-center justify-center transition-colors"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
            </svg>
          </button>
          <div>
            <p className="font-bold text-sm">Nuevo informe</p>
            <p className="text-primary-surface/60 text-xs">Selecciona el tipo de plantilla</p>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-900 mb-2">¿Qué tipo de informe necesitas?</h1>
          <p className="text-slate-500 text-sm">
            Cada plantilla genera un documento Word/PDF adaptado a la normativa SEC/RIC chilena.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {templates.map(t => (
            <button
              key={t.type}
              onClick={() => onSelect(t.type)}
              className="text-left bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-lg hover:border-primary/30 hover:-translate-y-0.5 transition-all group focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {/* Card header with gradient */}
              <div className={`bg-gradient-to-br ${t.color} p-6 flex items-center justify-between`}>
                <div className="text-white opacity-90">{t.icon}</div>
                <svg className="w-5 h-5 text-white/50 group-hover:text-white group-hover:translate-x-0.5 transition-all" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
                </svg>
              </div>

              <div className="p-5">
                <div className="mb-1">
                  <p className="font-bold text-slate-900">{t.title}</p>
                  <p className="text-xs font-semibold text-primary uppercase tracking-wide">{t.subtitle}</p>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed mt-2 mb-4">{t.description}</p>

                {/* Step count */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs text-slate-400">{t.steps.length} pasos:</span>
                  {t.steps.map((s, i) => (
                    <span key={i} className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-medium">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Info note */}
        <div className="mt-8 bg-primary-surface border border-primary/15 rounded-xl p-4 flex gap-3">
          <svg className="w-5 h-5 text-primary shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <p className="text-xs text-primary-light leading-relaxed">
            Puedes guardar el informe como borrador en cualquier momento y retomarlo después.
            El trabajo se guarda automáticamente mientras avanzas en el wizard.
          </p>
        </div>
      </div>
    </div>
  );
}
