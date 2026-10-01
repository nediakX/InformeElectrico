import { useState, useRef } from 'react';
import { BulletItem, PhotoItem, ReportStatus, ReportType, Severity, TestResult } from '../types';
import { evaluateTest, newBulletId, ObservationTemplate, TEST_CRITERIA } from '../lib/electrical';
import type { PasswordCheck } from '../lib/security';

// ─── Status Badge ───────────────────────────────────────────────────────────

const statusConfig: Record<ReportStatus, { label: string; classes: string }> = {
  borrador:   { label: 'Borrador',    classes: 'bg-warning-surface text-warning border border-warning/30' },
  revision:   { label: 'En revisión', classes: 'bg-primary-surface text-primary border border-primary/20' },
  finalizado: { label: 'Finalizado',  classes: 'bg-success-surface text-success border border-success/30' },
  exportado:  { label: 'Exportado',   classes: 'bg-slate-100 text-slate-600 border border-slate-200' },
};

export function StatusBadge({ status }: { status: ReportStatus }) {
  const { label, classes } = statusConfig[status];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${classes}`}>
      {label}
    </span>
  );
}

const typeConfig: Record<ReportType, { label: string; icon: string }> = {
  verificacion: { label: 'Verificación',    icon: '⚡' },
  inicial:      { label: 'Inicial / Técnico', icon: '📋' },
  imagenes:     { label: 'Imágenes',         icon: '📷' },
};

export function TypeBadge({ type }: { type: ReportType }) {
  const { label, icon } = typeConfig[type];
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-medium border border-slate-200">
      <span aria-hidden="true">{icon}</span>{label}
    </span>
  );
}

// ─── Auto-save Indicator ────────────────────────────────────────────────────

export type SaveState = 'saved' | 'saving' | 'error' | 'offline';

export function AutoSaveIndicator({ elapsed, state = 'saved' }: { elapsed: string; state?: SaveState }) {
  const text = state === 'saving' ? 'Guardando…' : state === 'error' ? 'Error al guardar, se reintentará' : state === 'offline' ? 'Guardado en este dispositivo' : `Guardado ${elapsed}`;
  const color = state === 'error' ? 'text-danger' : state === 'offline' ? 'text-warning' : 'text-success';
  return (
    <div className="flex items-center gap-1.5 text-xs text-primary-surface/70" role="status" aria-live="polite">
      {state === 'saving' ? (
        <svg className="w-3.5 h-3.5 animate-spin text-accent" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
      ) : (
        <svg className={`w-3.5 h-3.5 ${color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
          <polyline points="22 4 12 14.01 9 11.01"/>
        </svg>
      )}
      <span className="hidden sm:inline">{text}</span>
    </div>
  );
}

// ─── Password strength ──────────────────────────────────────────────────────

export function PasswordStrength({ check, visible }: { check: PasswordCheck; visible: boolean }) {
  if (!visible) return null;
  const colors = ['bg-danger', 'bg-danger', 'bg-warning', 'bg-success', 'bg-success'];
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className={`h-1.5 flex-1 rounded-full ${i < Math.max(1, check.score) ? colors[check.score] : 'bg-slate-200'}`} />
        ))}
      </div>
      <p className={`mt-1 text-xs font-semibold ${check.acceptable ? 'text-success' : 'text-warning'}`}>Seguridad: {check.label}</p>
      {check.issues.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {check.issues.map(issue => <li key={issue} className="text-[11px] text-slate-500">• {issue}</li>)}
        </ul>
      )}
    </div>
  );
}

// ─── Wizard Progress Bar ────────────────────────────────────────────────────

export function WizardProgress({ current, total, stepNames, onJump }: { current: number; total: number; stepNames: string[]; onJump?: (step: number) => void }) {
  const name = stepNames[current - 1] ?? '';
  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-semibold text-primary-surface/80 uppercase tracking-wide">Paso {current} de {total}</span>
        <span className="text-xs text-primary-surface/60">{name}</span>
      </div>
      <div className="flex gap-1" role="list" aria-label="Pasos del informe">
        {stepNames.map((step, i) => (
          <button
            key={step}
            type="button"
            role="listitem"
            onClick={() => onJump?.(i + 1)}
            title={step}
            aria-label={`Ir al paso ${i + 1}: ${step}`}
            aria-current={i + 1 === current ? 'step' : undefined}
            className={`h-1.5 flex-1 rounded-full transition-colors ${i + 1 <= current ? 'bg-accent' : 'bg-primary-light/40 hover:bg-primary-light'}`}
          />
        ))}
      </div>
    </div>
  );
}

// ─── Bullet Editor ──────────────────────────────────────────────────────────

interface BulletEditorProps {
  items: BulletItem[];
  onChange: (items: BulletItem[]) => void;
  placeholder?: string;
  groups?: string[];
  suggestions?: string[];
  /** Catálogo con norma y criticidad (observaciones). Activa los campos extra. */
  catalog?: ObservationTemplate[];
  showMeta?: boolean;
}

const SEVERITIES: Severity[] = ['Alta', 'Media', 'Baja'];
const severityClasses: Record<Severity, string> = {
  Alta: 'bg-danger-surface text-danger border-danger/30',
  Media: 'bg-warning-surface text-warning border-warning/30',
  Baja: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function BulletEditor({
  items,
  onChange,
  placeholder = 'Agregar observación...',
  groups = [],
  suggestions = [],
  catalog,
  showMeta = false,
}: BulletEditorProps) {
  const [newText, setNewText] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [catalogGroup, setCatalogGroup] = useState<string>('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const addItem = (text: string, extra: Partial<BulletItem> = {}) => {
    if (!text.trim()) return;
    if (items.some(i => i.text.trim() === text.trim())) return;
    onChange([...items, { id: newBulletId(), text: text.trim(), group: newGroup, ...extra }]);
    setNewText('');
  };

  const removeItem = (id: string) => onChange(items.filter(i => i.id !== id));
  const patchItem = (id: string, patch: Partial<BulletItem>) => onChange(items.map(i => (i.id === id ? { ...i, ...patch } : i)));
  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  const pool = catalog ? catalog.map(c => c.text) : suggestions;
  const filtered = pool.filter(s => newText.length > 1 && s.toLowerCase().includes(newText.toLowerCase()));
  const addFromPool = (text: string) => {
    const entry = catalog?.find(c => c.text === text);
    addItem(text, entry ? { norm: entry.norm, severity: entry.severity, group: entry.group } : {});
  };

  const handleDrop = (targetIdx: number) => {
    if (dragIndex !== null && dragIndex !== targetIdx) {
      const next = [...items];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIdx, 0, moved);
      onChange(next);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const catalogGroups = catalog ? Array.from(new Set(catalog.map(c => c.group))) : [];
  const visibleCatalog = catalog?.filter(c => (!catalogGroup || c.group === catalogGroup) && !items.some(i => i.text === c.text)) ?? [];

  return (
    <div className="space-y-1.5">
      {items.map((item, idx) => (
        <div
          key={item.id}
          draggable
          onDragStart={() => setDragIndex(idx)}
          onDragOver={e => { e.preventDefault(); setDragOverIndex(idx); }}
          onDrop={() => handleDrop(idx)}
          onDragEnd={() => { setDragIndex(null); setDragOverIndex(null); }}
          className={`group rounded-lg px-2 py-1.5 transition-all ${dragOverIndex === idx ? 'bg-primary-surface/60 border-t-2 border-primary/40' : 'hover:bg-slate-50'} ${dragIndex === idx ? 'opacity-40' : ''} ${showMeta ? 'border border-slate-100' : ''}`}
        >
          <div className="flex items-start gap-2">
            <div className="flex flex-col shrink-0 pt-1">
              <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} aria-label="Subir" className="text-slate-300 hover:text-primary disabled:opacity-30">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg>
              </button>
              <button type="button" onClick={() => move(idx, 1)} disabled={idx === items.length - 1} aria-label="Bajar" className="text-slate-300 hover:text-primary disabled:opacity-30">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
            </div>
            <span className="mt-2.5 text-[11px] font-mono font-bold text-slate-400 w-4 shrink-0">{idx + 1}</span>
            <div className="flex-1 min-w-0">
              <textarea
                value={item.text}
                onChange={e => patchItem(item.id, { text: e.target.value })}
                rows={Math.min(4, Math.max(1, Math.ceil(item.text.length / 80)))}
                aria-label={`Texto del ítem ${idx + 1}`}
                className="w-full resize-none text-sm text-slate-800 bg-transparent border-b border-transparent focus:border-slate-200 outline-none py-1.5 transition-colors"
              />
              {(showMeta || groups.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  {groups.length > 0 && (
                    <select value={item.group} onChange={e => patchItem(item.id, { group: e.target.value })} aria-label="Grupo" className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 outline-none">
                      <option value="">Sin grupo</option>
                      {groups.map(g => <option key={g} value={g}>{g}</option>)}
                    </select>
                  )}
                  {showMeta && (
                    <>
                      <input
                        value={item.norm ?? ''}
                        onChange={e => patchItem(item.id, { norm: e.target.value })}
                        placeholder="Norma (ej. RIC N°02)"
                        aria-label="Norma de referencia"
                        className="w-36 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 outline-none focus:border-primary/40"
                      />
                      <div className="flex gap-0.5" role="radiogroup" aria-label="Criticidad">
                        {SEVERITIES.map(s => (
                          <button
                            key={s}
                            type="button"
                            role="radio"
                            aria-checked={item.severity === s}
                            onClick={() => patchItem(item.id, { severity: item.severity === s ? undefined : s })}
                            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${item.severity === s ? severityClasses[s] : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'}`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeItem(item.id)}
              aria-label={`Eliminar ítem ${idx + 1}`}
              className="sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity text-slate-300 hover:text-danger p-1 rounded shrink-0"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
      ))}

      {/* Add row */}
      <div className="relative">
        <div className="flex items-center gap-2 border border-dashed border-slate-300 rounded-lg px-3 py-2.5 focus-within:border-primary focus-within:bg-primary-surface/30 transition-colors">
          <svg className="w-4 h-4 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          <input
            value={newText}
            onChange={e => { setNewText(e.target.value); setShowSuggestions(true); }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addFromPool(newText); setShowSuggestions(false); } }}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            placeholder={placeholder}
            aria-label={placeholder}
            className="flex-1 min-w-0 text-sm bg-transparent outline-none text-slate-700 placeholder:text-slate-400"
          />
          {groups.length > 0 && (
            <select value={newGroup} onChange={e => setNewGroup(e.target.value)} aria-label="Grupo del nuevo ítem" className="hidden sm:block max-w-36 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-600 outline-none">
              <option value="">Sin grupo</option>
              {groups.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          )}
          {newText && (
            <button type="button" onMouseDown={() => { addFromPool(newText); setShowSuggestions(false); }} className="text-xs text-primary font-semibold hover:text-primary-light">
              Agregar
            </button>
          )}
        </div>

        {showSuggestions && filtered.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 max-h-52 overflow-y-auto">
            {filtered.slice(0, 6).map(s => (
              <button key={s} type="button" onMouseDown={() => { addFromPool(s); setShowSuggestions(false); }} className="w-full text-left px-3 py-2.5 text-xs text-slate-700 hover:bg-primary-surface hover:text-primary transition-colors border-b border-slate-50 last:border-0 leading-relaxed">
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Catálogo normativo */}
      {catalog && (
        <div className="pt-3">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <p className="mr-1 text-xs text-slate-400 uppercase tracking-wide font-medium">Hallazgos frecuentes</p>
            {['', ...catalogGroups].map(g => (
              <button key={g || 'todos'} type="button" onClick={() => setCatalogGroup(g)} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${catalogGroup === g ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500 hover:text-primary'}`}>
                {g || 'Todos'}
              </button>
            ))}
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {visibleCatalog.map(c => (
              <button key={c.text} type="button" onClick={() => addFromPool(c.text)} className="flex w-full items-start gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-xs text-slate-600 hover:border-primary/30 hover:bg-primary-surface/40">
                <span className="mt-0.5 text-primary font-bold">+</span>
                <span className="flex-1">{c.text}</span>
                <span className="shrink-0 font-mono text-[10px] text-slate-400">{c.norm}</span>
                <span className={`shrink-0 rounded border px-1 text-[10px] font-semibold ${severityClasses[c.severity]}`}>{c.severity}</span>
              </button>
            ))}
            {!visibleCatalog.length && <p className="text-xs text-slate-400">Ya agregaste todos los hallazgos de este grupo.</p>}
          </div>
        </div>
      )}

      {!catalog && suggestions.length > 0 && (
        <div className="pt-2">
          <p className="text-xs text-slate-400 mb-2 uppercase tracking-wide font-medium">Frases frecuentes</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.filter(s => !items.some(i => i.text === s)).slice(0, 8).map(s => (
              <button key={s} type="button" onClick={() => addItem(s)} className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-primary-surface hover:text-primary text-slate-600 rounded-full border border-slate-200 hover:border-primary/30 transition-colors" title={s}>
                + {s.length > 42 ? s.slice(0, 42) + '…' : s}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Photo Card ─────────────────────────────────────────────────────────────

interface PhotoCardProps {
  photo?: PhotoItem;
  onAdd: (files: File[]) => void;
  onCaptionChange: (id: string, caption: string) => void;
  onRemove: (id: string) => void;
  onMove?: (id: string, delta: number) => void;
  onSetCover?: (id: string) => void;
  isCover?: boolean;
  index: number;
  total?: number;
  uploading?: boolean;
  captionSuggestions?: string[];
}

export function PhotoCard({ photo, onAdd, onCaptionChange, onRemove, onMove, onSetCover, isCover, index, total = 0, uploading, captionSuggestions = [] }: PhotoCardProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const listId = `captions-${photo?.id ?? 'new'}`;

  if (!photo) {
    return (
      <div className="aspect-[4/3] border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-3 p-3 transition-all hover:border-accent hover:bg-accent/5">
        {uploading ? (
          <p className="text-sm font-semibold text-accent-dark">Procesando fotos…</p>
        ) : (
          <>
            <div className="w-12 h-12 rounded-full bg-accent/10 flex items-center justify-center">
              <svg className="w-6 h-6 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                <circle cx="12" cy="13" r="4"/>
              </svg>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => cameraRef.current?.click()} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-primary-dark hover:bg-accent-dark">Cámara</button>
              <button type="button" onClick={() => galleryRef.current?.click()} className="rounded-lg border border-accent/40 bg-white px-3 py-1.5 text-xs font-bold text-accent-dark hover:bg-accent/10">Galería (varias)</button>
            </div>
            <p className="text-[11px] text-slate-400 text-center">También puedes pegar imágenes con Ctrl+V</p>
          </>
        )}
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { if (e.target.files?.length) onAdd(Array.from(e.target.files)); e.target.value = ''; }} />
        <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={e => { if (e.target.files?.length) onAdd(Array.from(e.target.files)); e.target.value = ''; }} />
      </div>
    );
  }

  const local = photo.url.startsWith('data:');
  return (
    <div className={`rounded-xl overflow-hidden border bg-white shadow-sm group ${isCover ? 'border-accent ring-2 ring-accent/30' : 'border-slate-200'}`}>
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        <img src={photo.url} alt={photo.caption || `Foto ${index + 1}`} className="w-full h-full object-cover" loading="lazy" />
        <div className="absolute top-2 right-2 flex gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
          {onMove && (
            <>
              <button type="button" onClick={() => onMove(photo.id, -1)} disabled={index === 0} aria-label="Mover antes" className="w-7 h-7 rounded-full bg-white/90 text-slate-700 flex items-center justify-center shadow disabled:opacity-40">‹</button>
              <button type="button" onClick={() => onMove(photo.id, 1)} disabled={index === total - 1} aria-label="Mover después" className="w-7 h-7 rounded-full bg-white/90 text-slate-700 flex items-center justify-center shadow disabled:opacity-40">›</button>
            </>
          )}
          <button type="button" onClick={() => onRemove(photo.id)} aria-label={`Eliminar foto ${index + 1}`} className="w-7 h-7 rounded-full bg-danger/90 text-white flex items-center justify-center hover:bg-danger shadow">
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div className="absolute bottom-2 left-2 flex gap-1">
          <span className="text-xs font-mono text-white/90 bg-black/50 px-1.5 py-0.5 rounded">#{String(index + 1).padStart(2, '0')}</span>
          {isCover && <span className="text-[10px] font-bold text-primary-dark bg-accent px-1.5 py-0.5 rounded">PORTADA</span>}
          {local && <span className="text-[10px] font-bold text-white bg-warning px-1.5 py-0.5 rounded" title="Se guardó en el dispositivo; se subirá cuando haya conexión al reabrir el informe">LOCAL</span>}
        </div>
        {onSetCover && !isCover && (
          <button type="button" onClick={() => onSetCover(photo.id)} className="absolute bottom-2 right-2 rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-semibold text-white sm:opacity-0 sm:group-hover:opacity-100">Usar de portada</button>
        )}
      </div>
      <div className="p-2">
        <input
          value={photo.caption}
          onChange={e => onCaptionChange(photo.id, e.target.value.toUpperCase())}
          placeholder="RÓTULO DE FOTO..."
          list={captionSuggestions.length ? listId : undefined}
          aria-label={`Rótulo de la foto ${index + 1}`}
          className="w-full text-xs font-semibold tracking-wide text-slate-700 uppercase bg-transparent outline-none placeholder:text-slate-300 placeholder:font-normal placeholder:normal-case placeholder:tracking-normal"
        />
        {captionSuggestions.length > 0 && (
          <datalist id={listId}>{captionSuggestions.map(s => <option key={s} value={s} />)}</datalist>
        )}
      </div>
    </div>
  );
}

// ─── Test Result Row ─────────────────────────────────────────────────────────

const testLabels: Record<string, string> = {
  continuidad: 'Continuidad de conductores',
  aislacion: 'Resistencia de aislación',
  tierra: 'Resistencia de puesta a tierra',
  bucle: 'Impedancia de bucle de falla',
  diferencial: 'Tiempo de disparo de diferenciales',
};

interface TestRowProps {
  test: TestResult;
  onChange: (t: TestResult) => void;
  onRemove?: () => void;
  onDuplicate?: () => void;
}

export function TestResultRow({ test, onChange, onRemove, onDuplicate }: TestRowProps) {
  const criterion = TEST_CRITERIA[test.type];
  const [expanded, setExpanded] = useState(false);

  // Al escribir un valor numérico se evalúa contra el criterio; los botones permiten corregir a mano.
  const setValue = (value: string) => {
    const auto = evaluateTest(test.type, value);
    onChange({ ...test, value, status: auto ?? (value ? test.status : 'pendiente') });
  };

  return (
    <div className={`border rounded-xl overflow-hidden transition-all ${
      test.status === 'cumple'    ? 'border-success/30 bg-success-surface/30' :
      test.status === 'no_cumple' ? 'border-danger/30 bg-danger-surface/30' :
                                   'border-slate-200 bg-white'
    }`}>
      <div className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-800">{testLabels[test.type] ?? test.label}</p>
            <p className="text-xs text-slate-500 mt-0.5">Criterio: {criterion?.label ?? '—'}</p>
            <input
              value={test.circuit ?? ''}
              onChange={e => onChange({ ...test, circuit: e.target.value })}
              placeholder="Circuito o tablero medido (ej. TDA 1 – C2 enchufes)"
              aria-label="Circuito o punto de medición"
              className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-primary/40"
            />
          </div>
          <div className="flex items-center gap-1 border border-slate-200 rounded-lg bg-white overflow-hidden shrink-0 self-start">
            <input
              value={test.value}
              onChange={e => setValue(e.target.value)}
              placeholder="—"
              inputMode="decimal"
              aria-label={`Valor medido en ${test.unit}`}
              className="w-20 text-center text-sm font-mono font-semibold text-slate-800 outline-none px-2 py-1.5 border-r border-slate-200"
            />
            <span className="px-2 text-xs text-slate-500 font-mono">{test.unit}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button type="button" onClick={() => onChange({ ...test, status: 'cumple' })} aria-pressed={test.status === 'cumple'} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${test.status === 'cumple' ? 'bg-success text-white shadow-sm' : 'bg-white text-slate-500 border border-slate-200 hover:border-success/50 hover:text-success'}`}>
            ✓ Cumple
          </button>
          <button type="button" onClick={() => onChange({ ...test, status: 'no_cumple' })} aria-pressed={test.status === 'no_cumple'} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${test.status === 'no_cumple' ? 'bg-danger text-white shadow-sm' : 'bg-white text-slate-500 border border-slate-200 hover:border-danger/50 hover:text-danger'}`}>
            ✕ No cumple
          </button>
          {test.value && evaluateTest(test.type, test.value) && <span className="text-[11px] text-slate-400">evaluado automáticamente</span>}
          <div className="ml-auto flex items-center gap-3">
            {onDuplicate && <button type="button" onClick={onDuplicate} className="text-xs text-slate-400 hover:text-primary">+ Otra medición</button>}
            {onRemove && <button type="button" onClick={onRemove} className="text-xs text-slate-400 hover:text-danger">Quitar</button>}
            <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="text-xs text-slate-400 hover:text-primary flex items-center gap-1 transition-colors">
              Metodología
              <svg className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          </div>
        </div>

        {expanded && (
          <div className="mt-3 pt-3 border-t border-slate-100">
            <textarea
              value={test.methodology}
              onChange={e => onChange({ ...test, methodology: e.target.value })}
              rows={3}
              aria-label="Metodología del ensayo"
              className="w-full text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5 outline-none resize-none focus:border-primary/40 focus:bg-white transition-colors"
            />
          </div>
        )}
      </div>
    </div>
  );
}
