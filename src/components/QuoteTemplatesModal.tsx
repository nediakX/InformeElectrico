import { useEffect, useRef, useState } from 'react';
import { QuoteData, QuoteTemplate } from '../types';
import { BUILT_IN_TEMPLATES, applyTemplate, deleteTemplate, fetchTemplates, saveTemplate, templateFromQuote } from '../lib/templates';
import { clp, num } from '../lib/quotes';

interface Props {
  userId: string;
  data: QuoteData;
  onApply: (next: QuoteData) => void;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'error' | 'warning') => void;
}

const templateTotal = (t: QuoteTemplate) => t.lines.reduce((sum, l) => sum + num(l.quantity) * num(l.unitPrice), 0);

export default function QuoteTemplatesModal({ userId, data, onApply, onClose, showToast }: Props) {
  const [own, setOwn] = useState<QuoteTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'append' | 'replace'>(data.lines.length ? 'append' : 'replace');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Refs: el padre puede pasar funciones nuevas en cada render; la carga debe ocurrir una sola vez.
  const closeRef = useRef(onClose);
  const toastRef = useRef(showToast);
  closeRef.current = onClose;
  toastRef.current = showToast;

  useEffect(() => {
    let active = true;
    fetchTemplates(userId)
      .then(list => { if (active) setOwn(list); })
      .catch(e => toastRef.current(`No se pudieron cargar tus plantillas: ${(e as Error).message}`, 'error'))
      .finally(() => { if (active) setLoading(false); });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', esc);
    return () => { active = false; document.removeEventListener('keydown', esc); };
  }, [userId]);

  const use = (t: QuoteTemplate) => {
    onApply(applyTemplate(data, t, mode));
    showToast(`Plantilla "${t.name}" aplicada: ${t.lines.length} partidas. Ajusta cantidades y precios.`, 'success');
    onClose();
  };

  const saveCurrent = async () => {
    if (!name.trim()) { showToast('Ponle un nombre a la plantilla.', 'warning'); return; }
    const template = templateFromQuote(name, description, data);
    if (!template.lines.length) { showToast('La cotización no tiene partidas para guardar.', 'warning'); return; }
    setSaving(true);
    try {
      const saved = await saveTemplate(userId, template);
      setOwn(list => [saved, ...list]);
      setName('');
      setDescription('');
      showToast(`Plantilla "${saved.name}" guardada.`, 'success');
    } catch (e) {
      showToast(`No se pudo guardar la plantilla: ${(e as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (t: QuoteTemplate) => {
    if (!window.confirm(`¿Eliminar la plantilla "${t.name}"?`)) return;
    try {
      await deleteTemplate(userId, t.id);
      setOwn(list => list.filter(x => x.id !== t.id));
    } catch (e) {
      showToast(`No se pudo eliminar: ${(e as Error).message}`, 'error');
    }
  };

  const card = (t: QuoteTemplate) => (
    <li key={t.id} className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-800">{t.name}{t.builtIn && <span className="ml-2 rounded bg-primary-surface px-1.5 py-0.5 text-[10px] font-bold text-primary">Incluida</span>}</p>
          {t.description && <p className="mt-0.5 text-xs text-slate-500">{t.description}</p>}
          <p className="mt-1 text-[11px] text-slate-400">{t.lines.length} partidas · costo directo de referencia {clp(templateTotal(t))}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <button type="button" onClick={() => use(t)} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white hover:bg-primary-light">Usar</button>
          {!t.builtIn && <button type="button" onClick={() => void remove(t)} className="text-[11px] text-slate-400 hover:text-danger">Eliminar</button>}
        </div>
      </div>
    </li>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="templates-title">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-slate-50 shadow-2xl sm:max-w-2xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-primary px-5 py-4 text-white">
          <div>
            <p id="templates-title" className="font-bold">Plantillas de cotización</p>
            <p className="text-xs text-primary-surface/60">Parte de una cotización armada y ajusta solo lo que cambia</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-light/50 hover:bg-primary-light">✕</button>
        </div>

        <div className="space-y-5 p-5">
          {data.lines.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs" role="radiogroup" aria-label="Cómo aplicar">
              <span className="font-semibold text-slate-600">Al usar una plantilla:</span>
              {([['append', 'Agregar a las partidas actuales'], ['replace', `Reemplazar las ${data.lines.length} partidas actuales`]] as const).map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)} className={`rounded-full px-3 py-1 font-semibold ${mode === value ? 'bg-primary text-white' : 'bg-white text-slate-600 border border-slate-200'}`}>{label}</button>
              ))}
            </div>
          )}

          <section>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Mis plantillas</p>
            {loading ? <p className="text-xs text-slate-400">Cargando…</p> : own.length ? <ul className="space-y-2">{own.map(card)}</ul> : <p className="text-xs text-slate-400">Aún no guardas plantillas propias. Abajo puedes guardar esta cotización como plantilla.</p>}
          </section>

          <section>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Incluidas en la app</p>
            <ul className="space-y-2">{BUILT_IN_TEMPLATES.map(card)}</ul>
          </section>

          <section className="rounded-xl border border-dashed border-primary/30 bg-white p-4">
            <p className="text-sm font-bold text-slate-800">Guardar esta cotización como plantilla</p>
            <p className="mb-3 text-xs text-slate-500">Se guardan las {data.lines.filter(l => l.description.trim()).length} partidas con sus precios, los alcances y las exclusiones. No se guardan los datos del cliente.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder="Nombre (ej. Mantención B/C Psinet)" aria-label="Nombre de la plantilla" className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-primary/50" />
              <input value={description} onChange={e => setDescription(e.target.value)} maxLength={200} placeholder="Descripción (opcional)" aria-label="Descripción de la plantilla" className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-primary/50" />
            </div>
            <button type="button" onClick={() => void saveCurrent()} disabled={saving} className="mt-3 rounded-lg bg-accent px-4 py-2 text-xs font-bold text-primary-dark hover:bg-accent-dark disabled:opacity-60">{saving ? 'Guardando…' : 'Guardar plantilla'}</button>
          </section>
        </div>
      </div>
    </div>
  );
}
