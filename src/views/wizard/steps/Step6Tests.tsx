import { TestResult, TestType, WizardData } from '../../../types';
import { TestResultRow } from '../../../components/SharedComponents';
import { makeTest } from '../defaults';
import { Update, UpdateDetails } from '../types';
import { Card, FieldGroup, SectionHeader, inputClass } from '../ui';

export default function Step6Tests({ data, update, updateDetails }: { data: WizardData; update: Update; updateDetails: UpdateDetails }) {
  const passed = data.tests.filter(t => t.status === 'cumple').length;
  const failed = data.tests.filter(t => t.status === 'no_cumple').length;
  const total = data.tests.length || 1;
  const types: TestType[] = ['continuidad', 'aislacion', 'tierra', 'bucle', 'diferencial'];
  const det = data.details;

  const replace = (t: TestResult) => update({ tests: data.tests.map(x => (x.id === t.id ? t : x)) });
  const remove = (id: string) => update({ tests: data.tests.filter(t => t.id !== id) });
  const duplicate = (t: TestResult) => {
    const count = data.tests.filter(x => x.type === t.type).length + 1;
    const copy = { ...makeTest(t.type, count), methodology: t.methodology };
    const idx = data.tests.findIndex(x => x.id === t.id);
    update({ tests: [...data.tests.slice(0, idx + 1), copy, ...data.tests.slice(idx + 1)] });
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="🧪" title="Pruebas y ensayos" subtitle="Al ingresar el valor se evalúa automáticamente contra el criterio (RIC N°19)" />

      <div className="flex items-center gap-3 bg-white rounded-xl border border-slate-200 p-3.5">
        <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden flex" role="img" aria-label={`${passed} cumplen, ${failed} no cumplen`}>
          <div className="bg-success h-full transition-all" style={{ width: `${(passed / total) * 100}%` }} />
          <div className="bg-danger h-full transition-all" style={{ width: `${(failed / total) * 100}%` }} />
        </div>
        <div className="flex items-center gap-3 shrink-0 text-xs font-semibold">
          <span className="text-success">{passed} cumple</span>
          {failed > 0 && <span className="text-danger">{failed} no cumple</span>}
          <span className="text-slate-400">{data.tests.length - passed - failed} pend.</span>
        </div>
      </div>

      {types.map(type => {
        const list = data.tests.filter(t => t.type === type);
        return (
          <div key={type} className="space-y-2">
            {list.map(test => (
              <TestResultRow key={test.id} test={test} onChange={replace} onDuplicate={() => duplicate(test)} onRemove={list.length > 1 ? () => remove(test.id) : undefined} />
            ))}
            {!list.length && <button type="button" onClick={() => update({ tests: [...data.tests, makeTest(type)] })} className="text-xs font-semibold text-primary">+ Agregar ensayo de {type}</button>}
            {type === 'tierra' && list.length > 0 && (
              <Card>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Detalle de la medición de puesta a tierra</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldGroup label="Método"><input value={det.groundingMethod ?? ''} onChange={e => updateDetails({ groundingMethod: e.target.value })} className={inputClass} /></FieldGroup>
                  <FieldGroup label="Tipo de terreno / condición"><input value={det.groundingSoil ?? ''} onChange={e => updateDetails({ groundingSoil: e.target.value })} placeholder="Ej. Arcilloso, seco" className={inputClass} /></FieldGroup>
                  <FieldGroup label="Distancia electrodo C (m)">
                    <input value={det.groundingDistanceC ?? ''} inputMode="decimal" onChange={e => {
                      const c = e.target.value;
                      const p = Number(c.replace(',', '.'));
                      updateDetails({ groundingDistanceC: c, groundingDistanceP: p > 0 ? (p * 0.62).toFixed(1).replace('.', ',') : det.groundingDistanceP });
                    }} className={inputClass} />
                  </FieldGroup>
                  <FieldGroup label="Distancia electrodo P – 62 % (m)"><input value={det.groundingDistanceP ?? ''} inputMode="decimal" onChange={e => updateDetails({ groundingDistanceP: e.target.value })} className={inputClass} /></FieldGroup>
                </div>
              </Card>
            )}
          </div>
        );
      })}
    </div>
  );
}
