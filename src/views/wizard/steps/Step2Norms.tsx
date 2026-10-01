import { uid } from '../../../lib/uid';
import { Instrument, ReportType, WizardData } from '../../../types';
import { COMPLEMENTARY_NORMS, RECOMMENDED_NORMS, RIC_NORMS } from '../constants';
import { calibrationStatus } from '../helpers';
import { Update } from '../types';
import { Card, SectionHeader } from '../ui';

export default function Step2Norms({ data, update, reportType }: { data: WizardData; update: Update; reportType: ReportType }) {
  const toggleNorm = (norm: string) => update({ norms: data.norms.includes(norm) ? data.norms.filter(n => n !== norm) : [...data.norms, norm] });
  const allRicSelected = RIC_NORMS.every(norm => data.norms.includes(norm));
  const selectedInstrumentCount = data.instruments.filter(i => i.selected).length;
  const patchInstrument = (id: string, patch: Partial<Instrument>) => update({ instruments: data.instruments.map(i => (i.id === id ? { ...i, ...patch } : i)) });

  return (
    <div className="space-y-6">
      <SectionHeader icon="📐" title="Normas e instrumentos" subtitle="Normativa aplicable y equipos de medición utilizados" />

      <Card>
        <div className="mb-4 flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Normativa aplicable</p>
            <p className="mt-1 text-xs text-slate-400">Selecciona solo las normas utilizadas para este informe.</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => update({ norms: allRicSelected ? data.norms.filter(n => !RIC_NORMS.includes(n)) : Array.from(new Set([...data.norms, ...RIC_NORMS])) })} className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary hover:border-primary/40">
              {allRicSelected ? 'Quitar RIC 1-19' : 'Seleccionar RIC 1-19'}
            </button>
            <button type="button" onClick={() => update({ norms: Array.from(new Set([...data.norms, ...RECOMMENDED_NORMS[reportType]])) })} className="rounded-lg border border-primary/20 bg-primary-surface px-2.5 py-1.5 text-xs font-semibold text-primary hover:border-primary/40">
              Usar recomendadas
            </button>
            <button type="button" onClick={() => update({ norms: [] })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700">Limpiar</button>
          </div>
        </div>
        <NormGroup title="Pliegos técnicos RIC" norms={RIC_NORMS} selected={data.norms} onToggle={toggleNorm} />
        <NormGroup title="Normas complementarias" norms={COMPLEMENTARY_NORMS} selected={data.norms} onToggle={toggleNorm} />
        <p className="mt-3 pt-3 border-t border-slate-100 text-xs font-medium text-slate-500">{data.norms.length} norma(s) seleccionada(s). Las observaciones del paso siguiente agregan su RIC automáticamente.</p>
      </Card>

      <Card>
        <div className="mb-4 flex items-start justify-between border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Instrumentos de medición</p>
            <p className="mt-1 text-xs text-slate-400">Se cargan desde Mi perfil. Marca los usados y verifica su calibración.</p>
          </div>
          <span className="rounded-full bg-primary-surface px-2.5 py-1 text-xs font-bold text-primary">{selectedInstrumentCount} seleccionado(s)</span>
        </div>
        <div className="space-y-3">
          {data.instruments.map(inst => {
            const calib = calibrationStatus(inst.calibrationDate);
            return (
              <div key={inst.id} className={`rounded-xl border p-3.5 transition-all ${inst.selected ? 'border-primary/30 bg-primary-surface/50' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" checked={inst.selected} onChange={() => patchInstrument(inst.id, { selected: !inst.selected })} aria-label={`Usar ${inst.name}`} className="mt-1 h-4 w-4 accent-[#0C2D4E]" />
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-semibold ${inst.selected ? 'text-primary' : 'text-slate-500'}`}>{inst.name}</p>
                    {inst.selected ? (
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input value={inst.model} onChange={e => patchInstrument(inst.id, { model: e.target.value })} placeholder="Marca / modelo" aria-label="Marca y modelo" className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-primary/40" />
                        <input value={inst.serialNumber ?? ''} onChange={e => patchInstrument(inst.id, { serialNumber: e.target.value })} placeholder="N° de serie" aria-label="Número de serie" className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-mono outline-none focus:border-primary/40" />
                        <input type="date" value={inst.calibrationDate} onChange={e => patchInstrument(inst.id, { calibrationDate: e.target.value })} aria-label="Fecha de calibración" className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-primary/40" />
                      </div>
                    ) : <p className="text-xs text-slate-400 font-mono">{inst.model}</p>}
                    {inst.selected && calib === 'expired' && <p className="mt-1.5 text-xs font-semibold text-danger">⚠ Calibración vencida (más de 12 meses).</p>}
                    {inst.selected && calib === 'soon' && <p className="mt-1.5 text-xs font-semibold text-warning">Calibración por vencer en los próximos 3 meses.</p>}
                    {inst.selected && calib === 'none' && <p className="mt-1.5 text-xs text-slate-400">Sin fecha de calibración registrada.</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <button type="button" onClick={() => update({ instruments: [...data.instruments, { id: `inst-${uid().slice(0, 6)}`, name: 'Otro instrumento', model: '', selected: true, calibrationDate: '' }] })} className="mt-3 text-xs font-semibold text-primary hover:text-primary-light">
          + Agregar instrumento para este informe
        </button>
      </Card>
    </div>
  );
}

function NormGroup({ title, norms, selected, onToggle }: { title: string; norms: string[]; selected: string[]; onToggle: (norm: string) => void }) {
  return (
    <div className="mb-4 last:mb-0">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</p>
      <div className="flex flex-wrap gap-2">
        {norms.map(norm => {
          const isSelected = selected.includes(norm);
          return (
            <button key={norm} type="button" onClick={() => onToggle(norm)} aria-pressed={isSelected} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${isSelected ? 'border-primary bg-primary text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-primary/40 hover:text-primary'}`}>
              {isSelected && <span className="mr-1">✓</span>}{norm}
            </button>
          );
        })}
      </div>
    </div>
  );
}
