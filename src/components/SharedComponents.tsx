import { useState, useRef } from 'react';
import { BulletItem, PhotoItem, ReportStatus, ReportType, TestResult } from '../types';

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
      <span>{icon}</span>{label}
    </span>
  );
}

// ─── Auto-save Indicator ────────────────────────────────────────────────────

export function AutoSaveIndicator({ elapsed }: { elapsed: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-primary-surface/60">
      <svg className="w-3.5 h-3.5 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
        <polyline points="22 4 12 14.01 9 11.01"/>
      </svg>
      <span>{elapsed || 'Guardado'}</span>
    </div>
  );
}

// ─── Wizard Progress Bar ────────────────────────────────────────────────────

export function WizardProgress({
  current,
  total,
  stepNames,
}: {
  current: number;
  total: number;
  stepNames: string[];
}) {
  const pct = total > 1 ? ((current - 1) / (total - 1)) * 100 : 100;
  const name = stepNames[current - 1] ?? '';

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-semibold text-primary-surface/80 uppercase tracking-wide">
          Paso {current} de {total}
        </span>
        <span className="text-xs text-primary-surface/60">{name}</span>
      </div>
      <div className="w-full h-1.5 bg-primary-light/40 rounded-full overflow-hidden">
        <div
          className="h-full bg-accent rounded-full transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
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
}

let bulletIdCounter = 2000;

export function BulletEditor({
  items,
  onChange,
  placeholder = 'Agregar observación...',
  suggestions = [],
}: BulletEditorProps) {
  const [newText, setNewText] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const addItem = (text: string) => {
    if (!text.trim()) return;
    onChange([...items, { id: String(bulletIdCounter++), text: text.trim(), group: '' }]);
    setNewText('');
  };

  const removeItem = (id: string) => onChange(items.filter(i => i.id !== id));

  const updateText = (id: string, text: string) =>
    onChange(items.map(i => (i.id === id ? { ...i, text } : i)));

  const filtered = suggestions.filter(
    s => newText.length > 1 && s.toLowerCase().includes(newText.toLowerCase()),
  );

  // Drag-and-drop handlers
  const handleDragStart = (idx: number) => setDragIndex(idx);
  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDragOverIndex(idx);
  };
  const handleDrop = (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const next = [...items];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(targetIdx, 0, moved);
    onChange(next);
    setDragIndex(null);
    setDragOverIndex(null);
  };
  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div className="space-y-1.5">
      {items.map((item, idx) => (
        <div
          key={item.id}
          draggable
          onDragStart={() => handleDragStart(idx)}
          onDragOver={e => handleDragOver(e, idx)}
          onDrop={() => handleDrop(idx)}
          onDragEnd={handleDragEnd}
          className={`flex items-center gap-2 group rounded-lg px-2 py-1 transition-all ${
            dragOverIndex === idx ? 'bg-primary-surface/60 border-t-2 border-primary/40' : 'hover:bg-slate-50'
          } ${dragIndex === idx ? 'opacity-40' : ''}`}
        >
          {/* Drag handle */}
          <div className="cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-400 shrink-0 p-0.5">
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="9" cy="7" r="1.5"/><circle cx="15" cy="7" r="1.5"/>
              <circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>
              <circle cx="9" cy="17" r="1.5"/><circle cx="15" cy="17" r="1.5"/>
            </svg>
          </div>
          <div className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
          <input
            value={item.text}
            onChange={e => updateText(item.id, e.target.value)}
            className="flex-1 text-sm text-slate-800 bg-transparent border-b border-transparent focus:border-slate-200 outline-none py-1.5 transition-colors"
          />
          <button
            onClick={() => removeItem(item.id)}
            className="opacity-0 group-hover:opacity-100 transition-opacity text-slate-300 hover:text-danger p-1 rounded shrink-0"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
      ))}

      {/* Add row */}
      <div className="relative">
        <div className="flex items-center gap-2 border border-dashed border-slate-300 rounded-lg px-3 py-2.5 focus-within:border-primary focus-within:bg-primary-surface/30 transition-colors">
          <svg className="w-4 h-4 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          <input
            ref={inputRef}
            value={newText}
            onChange={e => { setNewText(e.target.value); setShowSuggestions(true); }}
            onKeyDown={e => { if (e.key === 'Enter') { addItem(newText); setShowSuggestions(false); } }}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            placeholder={placeholder}
            className="flex-1 text-sm bg-transparent outline-none text-slate-700 placeholder:text-slate-400"
          />
          {newText && (
            <button
              onMouseDown={() => { addItem(newText); setShowSuggestions(false); }}
              className="text-xs text-primary font-semibold hover:text-primary-light"
            >
              Agregar
            </button>
          )}
        </div>

        {showSuggestions && filtered.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 max-h-52 overflow-y-auto">
            {filtered.slice(0, 6).map((s, i) => (
              <button
                key={i}
                onMouseDown={() => { addItem(s); setShowSuggestions(false); }}
                className="w-full text-left px-3 py-2.5 text-xs text-slate-700 hover:bg-primary-surface hover:text-primary transition-colors border-b border-slate-50 last:border-0 leading-relaxed"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quick-add suggestions */}
      {suggestions.length > 0 && (
        <div className="pt-2">
          <p className="text-xs text-slate-400 mb-2 uppercase tracking-wide font-medium">Frases frecuentes</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.slice(0, 6).map((s, i) => (
              <button
                key={i}
                onClick={() => addItem(s)}
                className="text-xs px-2.5 py-1 bg-slate-100 hover:bg-primary-surface hover:text-primary text-slate-600 rounded-full border border-slate-200 hover:border-primary/30 transition-colors"
                title={s}
              >
                + {s.length > 38 ? s.slice(0, 38) + '…' : s}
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
  onAdd: (file: File) => void;
  onCaptionChange: (id: string, caption: string) => void;
  onRemove: (id: string) => void;
  index: number;
}

export function PhotoCard({ photo, onAdd, onCaptionChange, onRemove, index }: PhotoCardProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  if (!photo) {
    return (
      <div
        onClick={() => fileRef.current?.click()}
        className="aspect-[4/3] border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-accent hover:bg-accent/5 transition-all group"
      >
        <div className="w-14 h-14 rounded-full bg-accent/10 group-hover:bg-accent/20 flex items-center justify-center transition-colors">
          <svg className="w-7 h-7 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
            <circle cx="12" cy="13" r="4"/>
          </svg>
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-accent">Agregar foto</p>
          <p className="text-xs text-slate-400 mt-0.5">Cámara o galería</p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={e => e.target.files?.[0] && onAdd(e.target.files[0])}
        />
      </div>
    );
  }

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm group">
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        <img src={photo.url} alt={photo.caption || `Foto ${index + 1}`} className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
        <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={() => onRemove(photo.id)}
            tabIndex={-1}
            aria-label={`Eliminar foto ${index + 1}`}
            className="w-7 h-7 rounded-full bg-danger/90 text-white flex items-center justify-center hover:bg-danger shadow"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <div className="absolute bottom-2 left-2">
          <span className="text-xs font-mono text-white/80 bg-black/40 px-1.5 py-0.5 rounded">
            #{String(index + 1).padStart(2, '0')}
          </span>
        </div>
      </div>
      <div className="p-2">
        <input
          value={photo.caption}
          onChange={e => onCaptionChange(photo.id, e.target.value.toUpperCase())}
          placeholder="RÓTULO DE FOTO..."
          className="w-full text-xs font-semibold tracking-wide text-slate-700 uppercase bg-transparent outline-none placeholder:text-slate-300 placeholder:font-normal placeholder:normal-case placeholder:tracking-normal"
        />
      </div>
    </div>
  );
}

// ─── Test Result Row ─────────────────────────────────────────────────────────

const testConfig: Record<string, { label: string; unit: string; methodology: string; threshold: string }> = {
  continuidad: {
    label: 'Continuidad de conductores',
    unit: 'Ω',
    methodology: 'Verificación de continuidad eléctrica conforme RIC N°1 Art. 4.3.7. Medición punto a punto con multímetro Fluke 87V.',
    threshold: '< 1 Ω',
  },
  aislacion: {
    label: 'Resistencia de aislamiento',
    unit: 'MΩ',
    methodology: 'Medición de resistencia de aislación conforme RIC N°1 Art. 4.3.5. Tensión de prueba 500 VDC con Fluke 1507.',
    threshold: '≥ 500 MΩ',
  },
  tierra: {
    label: 'Resistencia de puesta a tierra',
    unit: 'Ω',
    methodology: 'Medición de resistencia de electrodo de tierra conforme RIC N°1 Art. 3.2.10 y NCh Elec 4/2003. Método de tres puntos con telurímetro Fluke 1625-2.',
    threshold: '< 25 Ω',
  },
  bucle: {
    label: 'Impedancia de bucle de falla',
    unit: 'mΩ',
    methodology: 'Verificación de impedancia de bucle conforme DS 8/2019 Art. 18. Medición con certificador Metrel MI 3102H.',
    threshold: '< 200 mΩ',
  },
  diferencial: {
    label: 'Verificación de diferenciales',
    unit: 'ms',
    methodology: 'Ensayo de disparo de interruptores diferenciales conforme RIC N°1 Art. 4.3.9. Corriente de ensayo 30 mA, disparo máximo 300 ms.',
    threshold: '< 300 ms',
  },
};

interface TestRowProps {
  test: TestResult;
  onChange: (t: TestResult) => void;
}

export function TestResultRow({ test, onChange }: TestRowProps) {
  const cfg = testConfig[test.type] ?? { label: test.label, unit: test.unit, methodology: test.methodology, threshold: '—' };
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={`border rounded-xl overflow-hidden transition-all ${
      test.status === 'cumple'    ? 'border-success/30 bg-success-surface/30' :
      test.status === 'no_cumple' ? 'border-danger/30 bg-danger-surface/30' :
                                   'border-slate-200 bg-white'
    }`}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-800">{cfg.label}</p>
            <p className="text-xs text-slate-500 mt-0.5">Umbral: {cfg.threshold}</p>
          </div>
          <div className="flex items-center gap-1 border border-slate-200 rounded-lg bg-white overflow-hidden shrink-0">
            <input
              value={test.value}
              onChange={e => onChange({ ...test, value: e.target.value })}
              placeholder="—"
              className="w-16 text-center text-sm font-mono font-semibold text-slate-800 outline-none px-2 py-1.5 border-r border-slate-200"
            />
            <span className="px-2 text-xs text-slate-500 font-mono">{cfg.unit}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 mt-3">
          <button
            onClick={() => onChange({ ...test, status: 'cumple' })}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              test.status === 'cumple'
                ? 'bg-success text-white shadow-sm'
                : 'bg-white text-slate-500 border border-slate-200 hover:border-success/50 hover:text-success'
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            Cumple
          </button>
          <button
            onClick={() => onChange({ ...test, status: 'no_cumple' })}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              test.status === 'no_cumple'
                ? 'bg-danger text-white shadow-sm'
                : 'bg-white text-slate-500 border border-slate-200 hover:border-danger/50 hover:text-danger'
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
            No cumple
          </button>
          <button
            onClick={() => setExpanded(!expanded)}
            className="ml-auto text-xs text-slate-400 hover:text-primary flex items-center gap-1 transition-colors"
          >
            Metodología
            <svg className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </button>
        </div>

        {expanded && (
          <div className="mt-3 pt-3 border-t border-slate-100">
            <textarea
              value={test.methodology}
              onChange={e => onChange({ ...test, methodology: e.target.value })}
              rows={3}
              className="w-full text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5 outline-none resize-none focus:border-primary/40 focus:bg-white transition-colors"
            />
          </div>
        )}
      </div>
    </div>
  );
}
