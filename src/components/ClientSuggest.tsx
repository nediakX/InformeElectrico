import { useMemo, useState } from 'react';
import { ClientRecord, isSameClient, rutKind, searchClients } from '../lib/clients';

interface SuggestProps {
  directory: ClientRecord[];
  name: string;
  rut: string;
  onPick: (client: ClientRecord) => void;
}

/**
 * Sugiere clientes ya registrados por esta cuenta mientras se escribe el nombre
 * o el RUT. Al elegir uno se completan sus datos de una vez.
 */
export function ClientSuggestions({ directory, name, rut, onPick }: SuggestProps) {
  const [dismissedFor, setDismissedFor] = useState('');
  const query = rut.trim().length >= 3 ? rut : name;
  const matches = useMemo(() => {
    const byRut = rut.trim().length >= 3 ? searchClients(directory, rut) : [];
    const byName = searchClients(directory, name);
    const seen = new Set<string>();
    return [...byRut, ...byName].filter(c => (seen.has(c.key) ? false : (seen.add(c.key), true))).slice(0, 5);
  }, [directory, name, rut]);

  const visible = matches.filter(c => !isSameClient(c, name, rut));
  if (!visible.length || dismissedFor === query) return null;

  return (
    <div className="mt-3 rounded-xl border border-primary/15 bg-primary-surface/60 p-2" role="listbox" aria-label="Clientes registrados">
      <div className="mb-1 flex items-center justify-between px-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">Clientes que ya registraste</p>
        <button type="button" onClick={() => setDismissedFor(query)} className="text-[11px] text-slate-400 hover:text-slate-600">Ocultar</button>
      </div>
      <ul className="space-y-1">
        {visible.map(c => (
          <li key={c.key}>
            <button
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => onPick(c)}
              className="flex w-full items-start justify-between gap-3 rounded-lg bg-white px-3 py-2 text-left hover:bg-primary-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-800">{c.name}</span>
                <span className="block truncate text-xs text-slate-500">
                  {[c.rut, [c.address, c.commune].filter(Boolean).join(', '), c.email].filter(Boolean).join(' · ') || 'Sin más datos'}
                </span>
              </span>
              <span className="shrink-0 text-[11px] text-slate-400">{c.uses} uso{c.uses === 1 ? '' : 's'}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Pista visual del tipo de RUT (los de empresas suelen partir en 50.000.000). */
export function RutKindBadge({ rut }: { rut: string }) {
  const kind = rutKind(rut);
  if (!kind) return null;
  return (
    <span
      title="Referencia: los RUT de empresas suelen comenzar en 50.000.000 o más"
      className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-bold normal-case tracking-normal ${kind === 'empresa' ? 'bg-primary-surface text-primary' : 'bg-slate-100 text-slate-500'}`}
    >
      {kind === 'empresa' ? 'Empresa' : 'Persona natural'}
    </span>
  );
}
