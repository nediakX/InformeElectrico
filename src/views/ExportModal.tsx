import { useState } from 'react';
import { Report } from '../types';
import { ExportOptions } from '../lib/export';

interface Props {
  report: Partial<Report>;
  onClose: () => void;
  onExport: (format: 'pdf' | 'docx', options: ExportOptions) => Promise<void>;
}

const EXPORT_HISTORY = [
  { version: '1.0', format: 'docx' as const, date: '2024-03-15 14:32', filename: 'informe_apatitas_v1.0.docx' },
  { version: '1.1', format: 'pdf' as const, date: '2024-03-16 09:15', filename: 'informe_apatitas_v1.1.pdf' },
];

export default function ExportModal({ report, onClose, onExport }: Props) {
  const [format, setFormat] = useState<'pdf' | 'docx'>('pdf');
  const [options, setOptions] = useState<ExportOptions>({
    includeIndex: true,
    includeCoverLogo: true,
    filename: `informe_${(report.projectName || 'proyecto').toLowerCase().replace(/\s+/g, '_')}_v1.0`,
  });
  const [exporting, setExporting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await onExport(format, options);
      setExporting(false);
      setDone(true);
    } catch (e) {
      setExporting(false);
      setError((e as Error).message || 'No se pudo generar el documento.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-primary px-5 py-4 flex items-center justify-between">
          <div>
            <p className="text-white font-bold">Exportar informe</p>
            <p className="text-primary-surface/60 text-xs truncate max-w-[240px]">
              {report.projectName || 'Informe sin nombre'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-primary-light/50 hover:bg-primary-light flex items-center justify-center text-white transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className="p-5 space-y-5">
          {done ? (
            <div className="text-center py-6">
              <div className="w-16 h-16 bg-success-surface rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </div>
              <p className="font-bold text-slate-900 mb-1">¡Informe exportado!</p>
              <p className="text-sm text-slate-500">{options.filename}.{format}</p>
            </div>
          ) : (
            <>
              {/* Format selector */}
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2.5">Formato de exportación</p>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'pdf', label: 'PDF', desc: 'Listo para imprimir y compartir', icon: '📄' },
                    { id: 'docx', label: 'Word', desc: 'Editable en Microsoft Word', icon: '📝' },
                  ] as const).map(f => (
                    <button
                      key={f.id}
                      onClick={() => setFormat(f.id)}
                      className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                        format === f.id
                          ? 'border-primary bg-primary-surface shadow-sm'
                          : 'border-slate-200 bg-white hover:border-primary/30'
                      }`}
                    >
                      <p className="text-xl mb-1">{f.icon}</p>
                      <p className={`font-bold text-sm ${format === f.id ? 'text-primary' : 'text-slate-700'}`}>{f.label}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{f.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Options */}
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2.5">Opciones</p>
                <div className="space-y-2.5">
                  {[
                    { key: 'includeIndex', label: 'Incluir índice de contenidos', hint: 'Recomendado para informes con más de 5 secciones' },
                    { key: 'includeCoverLogo', label: 'Incluir logo en portada', hint: 'Logo de la empresa desde tu perfil' },
                  ].map(opt => (
                    <label key={opt.key} className="flex items-start gap-3 cursor-pointer p-3 rounded-xl border border-slate-200 hover:border-primary/30 hover:bg-slate-50 transition-all">
                      <div
                        onClick={() => setOptions(o => ({ ...o, [opt.key]: !o[opt.key as keyof ExportOptions] }))}
                        className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${
                          options[opt.key as keyof ExportOptions]
                            ? 'bg-primary border-primary'
                            : 'border-slate-300'
                        }`}
                      >
                        {options[opt.key as keyof ExportOptions] && (
                          <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                            <polyline points="20 6 9 17 4 12"/>
                          </svg>
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-700">{opt.label}</p>
                        <p className="text-xs text-slate-400">{opt.hint}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Filename */}
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Nombre del archivo</p>
                <div className="flex items-center gap-0 border border-slate-200 rounded-xl overflow-hidden focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10">
                  <input
                    value={options.filename}
                    onChange={e => setOptions(o => ({ ...o, filename: e.target.value }))}
                    className="flex-1 px-3.5 py-2.5 text-sm text-slate-800 bg-slate-50 outline-none font-mono"
                  />
                  <span className="px-3 py-2.5 text-sm text-slate-400 bg-slate-100 border-l border-slate-200 font-mono shrink-0">
                    .{format}
                  </span>
                </div>
              </div>

              {/* Action buttons */}
              {error && <p className="text-sm text-danger bg-danger-surface rounded-lg px-3 py-2">{error}</p>}
              <div className="flex gap-2 pt-1">
                <button
                  onClick={handleExport}
                  disabled={exporting}
                  className="flex-1 py-3 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {exporting ? (
                    <>
                      <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                      </svg>
                      Generando {format.toUpperCase()}...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      Descargar {format.toUpperCase()}
                    </>
                  )}
                </button>
                <button className="px-4 py-3 border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-2 text-sm font-medium">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                  </svg>
                  Compartir
                </button>
              </div>
            </>
          )}

          {/* Export history */}
          {EXPORT_HISTORY.length > 0 && !done && (
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Historial de exportaciones</p>
              <div className="space-y-1.5">
                {EXPORT_HISTORY.map((h, i) => (
                  <div key={i} className="flex items-center justify-between py-2 px-3 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-400 bg-slate-200 px-1.5 py-0.5 rounded">
                        v{h.version}
                      </span>
                      <span className="text-xs text-slate-500 font-mono">{h.format.toUpperCase()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">{h.date}</span>
                      <button className="text-xs text-primary hover:text-primary-light font-medium">↓</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
