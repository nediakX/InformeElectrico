import { useState } from 'react';
import { WizardData } from '../../../types';
import { BulletEditor } from '../../../components/SharedComponents';
import { correctiveWorkFor, newBulletId } from '../../../lib/electrical';
import { WORKS_SUGGESTIONS, WORK_GROUPS } from '../constants';
import { Update, UpdateDetails } from '../types';
import { Card, FieldGroup, SectionHeader, inputClass } from '../ui';

export default function Step4Works({ data, update, updateDetails, initialTab }: { data: WizardData; update: Update; updateDetails: UpdateDetails; initialTab: 'realized' | 'pending' | 'todo' }) {
  const [activeTab, setActiveTab] = useState<'realized' | 'pending' | 'todo'>(initialTab);
  const tabs = [
    { key: 'realized' as const, label: 'Realizados', items: data.worksRealized, field: 'worksRealized' as const },
    { key: 'todo' as const, label: 'A realizar', items: data.worksTodo, field: 'worksTodo' as const },
    { key: 'pending' as const, label: 'Pendientes', items: data.worksPending, field: 'worksPending' as const },
  ];
  const active = tabs.find(t => t.key === activeTab)!;
  const all = [...data.worksRealized, ...data.worksTodo, ...data.worksPending].map(w => w.text);
  const missing = data.observations.filter(o => !all.includes(correctiveWorkFor(o)));

  const generate = () => {
    const generated = missing.map(o => ({ id: newBulletId(), text: correctiveWorkFor(o), group: o.group }));
    update({ [active.field]: [...active.items, ...generated] } as Partial<WizardData>);
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="🔧" title="Trabajos" subtitle="Realizados, por realizar y pendientes" />

      {missing.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-700"><strong>{missing.length} observación(es)</strong> todavía no tienen un trabajo correctivo asociado.</p>
          <button type="button" onClick={generate} className="shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-bold text-primary-dark hover:bg-accent-dark">
            ⚡ Generar en "{active.label}"
          </button>
        </div>
      )}

      <div className="flex gap-1 bg-slate-200 rounded-xl p-1" role="tablist">
        {tabs.map(t => (
          <button key={t.key} role="tab" aria-selected={activeTab === t.key} onClick={() => setActiveTab(t.key)} className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${activeTab === t.key ? 'bg-white text-primary shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
            {t.label}
            {t.items.length > 0 && <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-xs ${activeTab === t.key ? 'bg-primary text-white' : 'bg-slate-300 text-slate-600'}`}>{t.items.length}</span>}
          </button>
        ))}
      </div>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Trabajos {active.label.toLowerCase()}</p>
        <BulletEditor key={active.key} items={active.items} onChange={items => update({ [active.field]: items } as Partial<WizardData>)} placeholder={`Agregar trabajo ${active.label.toLowerCase()}...`} groups={WORK_GROUPS} suggestions={WORKS_SUGGESTIONS} />
      </Card>

      <Card>
        <FieldGroup label="Materiales principales utilizados">
          <textarea value={data.details.materialsPrincipales ?? ''} onChange={e => updateDetails({ materialsPrincipales: e.target.value })} placeholder="Ej. Conductor libre de halógenos 4 mm² marca X; protecciones termomagnéticas curva C certificadas SEC; diferencial 2P 25 A 30 mA." className={`${inputClass} min-h-20 resize-y`} />
        </FieldGroup>
      </Card>
    </div>
  );
}
