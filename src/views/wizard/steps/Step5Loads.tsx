import { LoadCircuit, WizardData } from '../../../types';
import {
  BREAKER_SIZES, CONDUCTOR_AMPACITY, DEFAULT_LOAD_CIRCUITS, MAX_VOLTAGE_DROP_PCT, formatMm2, newLoadCircuit, summarizeLoads,
} from '../../../lib/electrical';
import { Update, UpdateDetails } from '../types';
import { Card, SectionHeader } from '../ui';
import UploadZone from '../UploadZone';

export default function Step5Loads({ data, update, updateDetails, userId }: { data: WizardData; update: Update; updateDetails: UpdateDetails; userId: string }) {
  const circuits = data.details.loadCircuits ?? [];
  const setCircuits = (next: LoadCircuit[]) => updateDetails({ loadCircuits: next });
  const patch = (id: string, p: Partial<LoadCircuit>) => setCircuits(circuits.map(c => (c.id === id ? { ...c, ...p } : c)));
  const summary = summarizeLoads(circuits);
  const cell = 'w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-mono outline-none focus:border-primary/40';

  return (
    <div className="space-y-6">
      <SectionHeader icon="⚡" title="Cuadro de cargas y esquema" subtitle="Cálculo automático de corriente, protección, conductor y caída de tensión" />

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cuadro de cargas</p>
            <p className="text-[11px] text-slate-400">Deja conductor y protección vacíos para usar la sugerencia (Ib ≤ In ≤ Iz y ΔV ≤ {MAX_VOLTAGE_DROP_PCT} %).</p>
          </div>
          <div className="flex gap-2">
            {!circuits.length && <button type="button" onClick={() => setCircuits(DEFAULT_LOAD_CIRCUITS())} className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary">Usar ejemplo residencial</button>}
            <button type="button" onClick={() => setCircuits([...circuits, newLoadCircuit({ name: `C${circuits.length + 1}` })])} className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-light">+ Circuito</button>
          </div>
        </div>

        <div className="overflow-x-auto -mx-1">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-2">Circuito</th><th className="pr-2 w-16">Fases</th><th className="pr-2 w-20">P (W)</th><th className="pr-2 w-14">cos φ</th><th className="pr-2 w-16">L (m)</th>
                <th className="pr-2 w-16 text-right">I (A)</th><th className="pr-2 w-24">Protección</th><th className="pr-2 w-24">Conductor</th><th className="pr-2 w-16 text-right">ΔV %</th><th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {circuits.map((c, i) => {
                const r = summary.results[i];
                return (
                  <tr key={c.id} className="border-b border-slate-100 align-top">
                    <td className="py-1.5 pr-2"><input value={c.name} onChange={e => patch(c.id, { name: e.target.value })} aria-label="Nombre del circuito" className={`${cell} font-sans`} /></td>
                    <td className="pr-2 py-1.5"><select value={c.phase} onChange={e => patch(c.id, { phase: e.target.value as LoadCircuit['phase'] })} aria-label="Fases" className={cell}><option value="mono">1F</option><option value="tri">3F</option></select></td>
                    <td className="pr-2 py-1.5"><input value={c.powerW} onChange={e => patch(c.id, { powerW: e.target.value })} inputMode="decimal" aria-label="Potencia en watts" className={`${cell} text-right`} /></td>
                    <td className="pr-2 py-1.5"><input value={c.powerFactor} onChange={e => patch(c.id, { powerFactor: e.target.value })} inputMode="decimal" aria-label="Factor de potencia" className={`${cell} text-right`} /></td>
                    <td className="pr-2 py-1.5"><input value={c.lengthM} onChange={e => patch(c.id, { lengthM: e.target.value })} inputMode="decimal" aria-label="Largo en metros" className={`${cell} text-right`} /></td>
                    <td className="pr-2 py-2.5 text-right font-mono font-semibold text-primary">{r.currentA !== null ? r.currentA.toFixed(1) : '—'}</td>
                    <td className="pr-2 py-1.5">
                      <select value={c.protectionA} onChange={e => patch(c.id, { protectionA: e.target.value })} aria-label="Protección" className={cell}>
                        <option value="">{r.suggestedProtectionA ? `Auto ${r.suggestedProtectionA} A` : 'Auto'}</option>
                        {BREAKER_SIZES.map(b => <option key={b} value={b}>{b} A</option>)}
                      </select>
                    </td>
                    <td className="pr-2 py-1.5">
                      <select value={c.conductorMm2} onChange={e => patch(c.id, { conductorMm2: e.target.value })} aria-label="Conductor" className={cell}>
                        <option value="">{r.suggestedConductorMm2 ? `Auto ${formatMm2(r.suggestedConductorMm2)}` : 'Auto'}</option>
                        {CONDUCTOR_AMPACITY.map(o => <option key={o.mm2} value={o.mm2}>{formatMm2(o.mm2)} mm²</option>)}
                      </select>
                    </td>
                    <td className={`pr-2 py-2.5 text-right font-mono font-semibold ${r.voltageDropPct !== null && r.voltageDropPct > MAX_VOLTAGE_DROP_PCT ? 'text-danger' : 'text-slate-700'}`}>{r.voltageDropPct !== null ? r.voltageDropPct.toFixed(2) : '—'}</td>
                    <td className="py-1.5">
                      <button type="button" onClick={() => setCircuits(circuits.filter(x => x.id !== c.id))} aria-label={`Quitar ${c.name}`} className="p-1 text-slate-300 hover:text-danger">✕</button>
                    </td>
                  </tr>
                );
              })}
              {circuits.map((c, i) => summary.results[i].warnings.length > 0 && (
                <tr key={`${c.id}-w`}><td colSpan={10} className="pb-1 text-[11px] text-danger">⚠ {c.name}: {summary.results[i].warnings.join(' ')}</td></tr>
              ))}
            </tbody>
            {circuits.length > 0 && (
              <tfoot>
                <tr className="bg-primary-surface/50 font-bold text-primary">
                  <td className="py-2 pl-1" colSpan={2}>TOTAL</td>
                  <td className="text-right pr-2 font-mono">{summary.totalW.toLocaleString('es-CL')}</td>
                  <td colSpan={7} className="pl-2 text-[11px] font-semibold">{summary.totalKw.toFixed(2)} kW · {summary.issues ? `${summary.issues} alerta(s)` : 'sin alertas'}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="text-[11px] text-slate-400 mt-2">I = P/(220·cos φ) monofásico · I = P/(√3·380·cos φ) trifásico · ΔV con ρ Cu 0,018 Ω·mm²/m. Capacidades referenciales NCh Elec 4/2003 (cobre en ducto).</p>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Esquema unilineal</p>
        <p className="text-xs text-slate-400 mb-3">Diagrama unifilar de la instalación.</p>
        <UploadZone userId={userId} folder="esquemas" url={data.schemaUrl} onUpload={url => update({ schemaUrl: url })} onClear={() => update({ schemaUrl: '' })} label="Subir esquema unilineal" hint="Foto del diagrama o imagen exportada" />
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Cálculos adjuntos (opcional)</p>
        <UploadZone userId={userId} folder="calculos" url={data.calcUrl} onUpload={url => update({ calcUrl: url })} onClear={() => update({ calcUrl: '' })} label="Subir planilla o cálculo" hint="Imagen de la planilla de cálculo" />
      </Card>
    </div>
  );
}
