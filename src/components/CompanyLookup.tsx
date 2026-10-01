import { useState } from 'react';
import { CompanyInfo, lookupCompany, matchCommune, matchRegion, titleCase } from '../lib/companyLookup';
import { rutKind } from '../lib/clients';

export interface CompanyFill {
  name: string;
  address: string;
  commune: string;
  region: string;
  info: CompanyInfo;
}

/**
 * Botón "Completar desde el SII" para RUT de empresas. Consulta solo al hacer
 * clic (cada consulta nueva gasta un crédito del servicio) y nunca para RUT de
 * personas naturales, según la Política de Seguridad de la Información.
 */
export function CompanyLookupButton({ rut, onFill }: { rut: string; onFill: (fill: CompanyFill) => void }) {
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; message?: string; info?: CompanyInfo; forRut?: string }>({ status: 'idle' });
  if (rutKind(rut) !== 'empresa') return null;

  const run = async () => {
    setState({ status: 'loading' });
    try {
      const info = await lookupCompany(rut);
      const region = matchRegion(info.region);
      const place = info.commune ? matchCommune(info.commune, region) : null;
      onFill({
        name: info.name,
        address: titleCase(info.address),
        commune: place?.commune ?? '',
        region: place?.region ?? region ?? '',
        info,
      });
      setState({ status: 'done', info, forRut: rut });
    } catch (e) {
      setState({ status: 'error', message: (e as Error).message });
    }
  };

  const shown = state.status === 'done' && state.forRut === rut ? state.info : undefined;
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={run}
        disabled={state.status === 'loading'}
        className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary hover:border-primary/40 disabled:opacity-60"
      >
        {state.status === 'loading' ? 'Consultando al SII…' : 'Completar datos desde el SII'}
      </button>
      {state.status === 'error' && <p role="alert" className="mt-1 text-xs text-danger">{state.message}</p>}
      {shown && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600" role="status">
          <p><strong className="text-slate-800">{shown.name}</strong>{shown.type ? ` · ${titleCase(shown.type)}` : ''}</p>
          {shown.activities[0] && <p className="mt-0.5">Giro: {titleCase(shown.activities[0].description)}{shown.activities.length > 1 ? ` (+${shown.activities.length - 1} actividades)` : ''}</p>}
          {shown.endDate
            ? <p className="mt-0.5 font-semibold text-warning">⚠ Registra término de giro el {shown.endDate}.</p>
            : shown.startDate && <p className="mt-0.5 text-slate-400">Inicio de actividades: {shown.startDate}</p>}
        </div>
      )}
    </div>
  );
}
