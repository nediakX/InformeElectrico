import { ReportType, UserProfile, WizardData } from '../../../types';
import { isValidRut } from '../../../lib/security';
import { generateConclusions, summarizeLoads } from '../../../lib/electrical';
import { calibrationStatus } from '../helpers';
import { Update, UpdateDetails } from '../types';
import { Card, FieldGroup, SectionHeader, inputClass } from '../ui';
import SignatureCapture from '../../../components/SignatureCapture';

export default function StepReview({ data, updateDetails, reportType, user, onGoToStep, stepTitles }: { data: WizardData; update: Update; updateDetails: UpdateDetails; reportType: ReportType; user: UserProfile; onGoToStep: (s: number) => void; stepTitles: string[] }) {
  const stepOf = (title: string) => stepTitles.indexOf(title) + 1;
  const photosStep = stepOf('Informe fotográfico');
  const det = data.details;
  const expired = data.instruments.filter(i => i.selected && calibrationStatus(i.calibrationDate) === 'expired');
  const highWithoutWork = data.observations.filter(o => o.severity === 'Alta').length > 0 && !data.worksRealized.length && !data.worksTodo.length && !data.worksPending.length;
  const loads = summarizeLoads(det.loadCircuits ?? []);

  const checks: { label: string; ok: boolean; step: number; warn?: boolean }[] = [
    { label: 'Nombre del proyecto', ok: !!data.projectName, step: 1 },
    { label: 'Cliente y RUT válido', ok: !!data.client && (!data.clientRut || isValidRut(data.clientRut)), step: 1 },
    { label: 'Dirección y comuna', ok: !!data.address && !!data.commune, step: 1 },
    { label: 'Fotos con rótulo', ok: data.photos.length > 0 && data.photos.every(p => p.caption), step: photosStep },
  ];
  if (reportType !== 'imagenes') {
    checks.push(
      { label: 'Normativa seleccionada', ok: data.norms.length > 0, step: stepOf('Normas e instrumentos') },
      { label: 'Instrumentos con calibración vigente', ok: data.instruments.some(i => i.selected) && !expired.length, step: stepOf('Normas e instrumentos') },
      { label: 'Observaciones con norma y criticidad', ok: data.observations.length > 0 && data.observations.every(o => o.norm && o.severity), step: stepOf(reportType === 'inicial' ? 'Observaciones' : 'Inspección inicial') },
      { label: 'Trabajos asociados a hallazgos críticos', ok: !highWithoutWork, step: stepOf(reportType === 'inicial' ? 'Trabajos pendientes' : 'Trabajos') },
      { label: 'Cuadro de cargas sin alertas', ok: (det.loadCircuits?.length ?? 0) > 0 && loads.issues === 0, step: stepOf('Cuadro de cargas'), warn: true },
    );
  }
  if (reportType === 'verificacion') {
    checks.push({ label: 'Todos los ensayos medidos', ok: data.tests.every(t => t.status !== 'pendiente'), step: stepOf('Pruebas y ensayos') });
  }
  const complete = checks.filter(f => f.ok).length;

  const autoGenerate = () => {
    const result = generateConclusions({
      observations: data.observations, tests: reportType === 'verificacion' ? data.tests : [],
      worksRealized: data.worksRealized, worksPending: data.worksPending, worksTodo: data.worksTodo,
      loadCircuits: det.loadCircuits, installationType: data.installationType,
    });
    updateDetails(result);
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="✅" title="Revisión final" subtitle="Verifica el contenido, redacta conclusiones y finaliza" />

      <Card>
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-bold text-slate-800">Completitud del informe</p>
          <span className={`text-sm font-bold ${complete === checks.length ? 'text-success' : 'text-warning'}`}>{complete}/{checks.length}</span>
        </div>
        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-4">
          <div className={`h-full rounded-full transition-all ${complete === checks.length ? 'bg-success' : 'bg-accent'}`} style={{ width: `${(complete / checks.length) * 100}%` }} />
        </div>
        <div className="space-y-1.5">
          {checks.map(f => (
            <button key={f.label} type="button" onClick={() => !f.ok && onGoToStep(f.step)} className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-slate-50">
              <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold text-white ${f.ok ? 'bg-success' : f.warn ? 'bg-warning' : 'bg-slate-300'}`}>{f.ok ? '✓' : '!'}</span>
              <span className={`text-xs ${f.ok ? 'text-slate-700' : 'text-slate-500'}`}>{f.label}</span>
              {!f.ok && <span className="text-xs text-primary font-medium ml-auto">Ir al paso {f.step} →</span>}
            </button>
          ))}
        </div>
        {expired.length > 0 && <p className="mt-3 text-xs text-danger">Calibración vencida: {expired.map(i => i.name).join(', ')}.</p>}
      </Card>

      {reportType !== 'imagenes' && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-slate-800">Conclusiones y recomendaciones</p>
              <p className="text-xs text-slate-400">Se redactan a partir de observaciones, trabajos, ensayos y cuadro de cargas. Puedes editarlas.</p>
            </div>
            <button type="button" onClick={autoGenerate} className="rounded-lg bg-accent px-3 py-2 text-xs font-bold text-primary-dark hover:bg-accent-dark">⚡ {det.conclusions ? 'Regenerar' : 'Generar automáticamente'}</button>
          </div>
          <FieldGroup label="Conclusiones">
            <textarea value={det.conclusions ?? ''} onChange={e => updateDetails({ conclusions: e.target.value })} placeholder="Si lo dejas vacío, el informe usará el texto generado automáticamente." className={`${inputClass} min-h-32 resize-y`} />
          </FieldGroup>
          <div className="mt-3">
            <FieldGroup label="Recomendaciones (una por línea)">
              <textarea value={det.recommendations ?? ''} onChange={e => updateDetails({ recommendations: e.target.value })} className={`${inputClass} min-h-24 resize-y`} />
            </FieldGroup>
          </div>
        </Card>
      )}

      <Card>
        <p className="text-sm font-bold text-slate-800 mb-3">Firmas y revisión</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FieldGroup label="N° de revisión"><input value={det.revisionNumber ?? '00'} onChange={e => updateDetails({ revisionNumber: e.target.value })} maxLength={4} className={inputClass} /></FieldGroup>
          <FieldGroup label="Revisado por"><input value={det.reviewerName ?? ''} onChange={e => updateDetails({ reviewerName: e.target.value })} placeholder="Nombre" className={inputClass} /></FieldGroup>
          <FieldGroup label="Cargo del revisor"><input value={det.reviewerRole ?? ''} onChange={e => updateDetails({ reviewerRole: e.target.value })} placeholder="Ej. Ingeniero eléctrico" className={inputClass} /></FieldGroup>
        </div>
        <p className="mt-2 text-xs text-slate-400">Preparado por: <strong>{user.name || user.email}</strong>{user.licenseClass ? ` · Instalador Clase ${user.licenseClass}` : ''}. La firma digital se toma de Mi perfil.</p>
      </Card>

      <Card>
        <p className="text-sm font-bold text-slate-800">Recepción conforme del cliente</p>
        <p className="mb-3 text-xs text-slate-400">Opcional. El cliente firma en este equipo al terminar la visita; la firma se agrega al Word y al PDF.</p>
        <SignatureCapture
          userId={user.id}
          statement={`Declaro haber recibido la información de este informe sobre la instalación eléctrica ubicada en ${[data.address, data.commune].filter(Boolean).join(', ') || 'la dirección indicada'}, con fecha ${data.date || 'de hoy'}.`}
          value={det.clientSignature}
          defaultName={data.client}
          defaultRut={data.clientRut}
          onChange={clientSignature => updateDetails({ clientSignature })}
        />
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Resumen</p>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          {[
            ['Observaciones', data.observations.length],
            ['Trabajos', data.worksRealized.length + data.worksTodo.length + data.worksPending.length],
            ['Ensayos medidos', data.tests.filter(t => t.status !== 'pendiente').length],
            ['Fotos', data.photos.length],
          ].map(([label, value]) => (
            <div key={label as string} className="rounded-xl bg-slate-50 p-3">
              <p className="text-xl font-black text-primary">{value}</p>
              <p className="text-slate-500">{label}</p>
            </div>
          ))}
        </div>
        {data.photos.length > 0 && (
          <div className="mt-4 grid grid-cols-4 gap-2">
            {data.photos.slice(0, 4).map(p => (
              <div key={p.id} className="aspect-[4/3] overflow-hidden rounded border border-slate-200 bg-slate-100">
                <img src={p.url} alt={p.caption} className="h-full w-full object-cover" />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
