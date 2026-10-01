import { useEffect, useState } from 'react';
import { Report } from '../types';
import type { ExportOptions } from '../lib/export';
import { friendlyError } from '../lib/errors';

export type ExportAction = 'download' | 'share';

interface Props {
  report: Report;
  onClose: () => void;
  onExport: (format: 'pdf' | 'docx', options: ExportOptions, action: ExportAction) => Promise<void>;
  /** Abre el envío por correo con el formato y opciones elegidos. */
  onEmail?: (format: 'pdf' | 'docx', options: ExportOptions) => void;
}

const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

function slug(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'proyecto';
}

export default function ExportModal({ report, onClose, onExport, onEmail }: Props) {
  const [format, setFormat] = useState<'pdf' | 'docx'>('pdf');
  const nextVersion = `1.${report.exportHistory.length}`;
  const [options, setOptions] = useState<ExportOptions>({
    includeIndex: report.type !== 'imagenes',
    includeCoverLogo: true,
    filename: `informe_${slug(report.projectName)}_v${nextVersion}`,
  });
  const [busy, setBusy] = useState<ExportAction | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, onClose]);

  const run = async (action: ExportAction) => {
    setBusy(action);
    setError(null);
    try {
      await onExport(format, options, action);
      setDone(true);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(friendlyError(e, 'No se pudo generar el documento.'));
    } finally {
      setBusy(null);
    }
  };

  const toggles: { key: 'includeIndex' | 'includeCoverLogo'; label: string; hint: string }[] = [
    ...(report.type !== 'imagenes' ? [{ key: 'includeIndex' as const, label: 'Incluir control de revisiones e índice', hint: 'El índice del PDF muestra las páginas reales' }] : []),
    { key: 'includeCoverLogo', label: 'Incluir logo de la empresa', hint: 'Se toma de Mi perfil → Empresa' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="export-title">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="bg-primary px-5 py-4 flex items-center justify-between">
          <div className="min-w-0">
            <p id="export-title" className="text-white font-bold">Exportar informe</p>
            <p className="text-primary-surface/60 text-xs truncate">{report.projectName || 'Informe sin nombre'}</p>
          </div>
          <button onClick={onClose} disabled={Boolean(busy)} aria-label="Cerrar" className="w-8 h-8 rounded-full bg-primary-light/50 hover:bg-primary-light flex items-center justify-center text-white">✕</button>
        </div>

        <div className="p-5 space-y-5">
          {done ? (
            <div className="text-center py-6">
              <div className="w-16 h-16 bg-success-surface rounded-full flex items-center justify-center mx-auto mb-4 text-2xl text-success">✓</div>
              <p className="font-bold text-slate-900 mb-1">¡Informe generado!</p>
              <p className="text-sm text-slate-500 font-mono break-all">{options.filename}.{format}</p>
              <button onClick={onClose} className="mt-5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white">Listo</button>
            </div>
          ) : (
            <>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2.5">Formato</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup">
                  {([
                    { id: 'pdf', label: 'PDF', desc: 'Para enviar e imprimir', icon: '📄' },
                    { id: 'docx', label: 'Word', desc: 'Editable en Microsoft Word', icon: '📝' },
                  ] as const).map(f => (
                    <button key={f.id} role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={`p-3.5 rounded-xl border-2 text-left transition-all ${format === f.id ? 'border-primary bg-primary-surface shadow-sm' : 'border-slate-200 bg-white hover:border-primary/30'}`}>
                      <p className="text-xl mb-1" aria-hidden="true">{f.icon}</p>
                      <p className={`font-bold text-sm ${format === f.id ? 'text-primary' : 'text-slate-700'}`}>{f.label}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{f.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                {toggles.map(opt => (
                  <label key={opt.key} className="flex items-start gap-3 cursor-pointer p-3 rounded-xl border border-slate-200 hover:border-primary/30 hover:bg-slate-50">
                    <input type="checkbox" checked={options[opt.key]} onChange={() => setOptions(o => ({ ...o, [opt.key]: !o[opt.key] }))} className="mt-0.5 h-4 w-4 accent-[#0C2D4E]" />
                    <span>
                      <span className="block text-sm font-medium text-slate-700">{opt.label}</span>
                      <span className="block text-xs text-slate-400">{opt.hint}</span>
                    </span>
                  </label>
                ))}
              </div>

              <div>
                <label htmlFor="export-filename" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Nombre del archivo</label>
                <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10">
                  <input id="export-filename" value={options.filename} maxLength={120} onChange={e => setOptions(o => ({ ...o, filename: e.target.value }))} className="flex-1 min-w-0 px-3.5 py-2.5 text-sm text-slate-800 bg-slate-50 outline-none font-mono" />
                  <span className="px-3 py-2.5 text-sm text-slate-400 bg-slate-100 border-l border-slate-200 font-mono shrink-0">.{format}</span>
                </div>
              </div>

              {error && <p role="alert" className="text-sm text-danger bg-danger-surface rounded-lg px-3 py-2">{error}</p>}
              <div className="flex gap-2 pt-1">
                <button onClick={() => run('download')} disabled={Boolean(busy)} className="flex-1 py-3 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-70">
                  {busy === 'download' ? `Generando ${format.toUpperCase()}…` : `Descargar ${format.toUpperCase()}`}
                </button>
                {canShareFiles && (
                  <button onClick={() => run('share')} disabled={Boolean(busy)} className="px-4 py-3 border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 text-sm font-medium disabled:opacity-60">
                    {busy === 'share' ? 'Preparando…' : 'Compartir'}
                  </button>
                )}
              </div>
              {onEmail && (
                <button onClick={() => onEmail(format, options)} disabled={Boolean(busy)} className="w-full py-2.5 border border-primary/20 bg-primary-surface rounded-xl text-primary text-sm font-semibold hover:border-primary/40 disabled:opacity-60">
                  ✉ Enviar por correo al cliente
                </button>
              )}
              <p className="text-[11px] text-slate-400">Las imágenes se incluyen con su proporción original. Revisa conclusiones y firmas en el último paso del informe antes de exportar.</p>
            </>
          )}

          {report.exportHistory.length > 0 && !done && (
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Historial de exportaciones</p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {report.exportHistory.slice().reverse().map(h => (
                  <div key={`${h.version}-${h.date}`} className="flex items-center justify-between gap-2 py-2 px-3 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-mono font-bold text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded">v{h.version}</span>
                      <span className="text-xs text-slate-500 font-mono">{h.format.toUpperCase()}</span>
                      <span className="truncate text-xs text-slate-400">{h.filename}</span>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">{h.date}</span>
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
