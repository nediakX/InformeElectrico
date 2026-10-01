import { ReportType, WizardData } from '../../../types';
import { BulletEditor } from '../../../components/SharedComponents';
import { OBSERVATION_CATALOG, OBSERVATION_GROUPS } from '../../../lib/electrical';
import { ricFromNorm } from '../helpers';
import { Update, UpdateDetails } from '../types';
import { Card, FieldGroup, SectionHeader, inputClass } from '../ui';
import UploadZone from '../UploadZone';

export default function Step3Inspection({ data, update, updateDetails, userId, reportType }: { data: WizardData; update: Update; updateDetails: UpdateDetails; userId: string; reportType: ReportType }) {
  const high = data.observations.filter(o => o.severity === 'Alta').length;
  const medium = data.observations.filter(o => o.severity === 'Media').length;
  const low = data.observations.filter(o => o.severity === 'Baja').length;

  const setObservations = (observations: WizardData['observations']) => {
    const rics = observations.map(o => ricFromNorm(o.norm)).filter((r): r is string => Boolean(r));
    update({ observations, norms: Array.from(new Set([...data.norms, ...rics])) });
  };

  return (
    <div className="space-y-6">
      <SectionHeader icon="🔍" title={reportType === 'inicial' ? 'Observaciones encontradas' : 'Inspección inicial'} subtitle="Descripción, planta y hallazgos con su norma y criticidad" />

      <Card>
        <FieldGroup label="Descripción del inmueble y de la instalación existente">
          <textarea value={data.details.buildingDescription ?? ''} onChange={e => updateDetails({ buildingDescription: e.target.value })} placeholder="Ej. Inmueble de 2 pisos; empalme monofásico en fachada; tablero general en cocina y 2 tableros de distribución por habitación." className={`${inputClass} min-h-24 resize-y`} />
        </FieldGroup>
      </Card>

      <Card>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Planta o imagen de emplazamiento</p>
        <UploadZone userId={userId} folder="planos" url={data.plantPhotoUrl} onUpload={url => update({ plantPhotoUrl: url })} onClear={() => update({ plantPhotoUrl: '' })} label="Subir planta o croquis" hint="Foto, captura o imagen exportada de AutoCAD" />
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Hallazgos</p>
            <p className="text-xs text-slate-400">Elige del catálogo (trae norma y criticidad) o escribe los tuyos.</p>
          </div>
          {data.observations.length > 0 && (
            <div className="flex gap-1.5 text-[11px] font-bold">
              <span className="rounded bg-danger-surface px-2 py-0.5 text-danger">{high} alta</span>
              <span className="rounded bg-warning-surface px-2 py-0.5 text-warning">{medium} media</span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-500">{low} baja</span>
            </div>
          )}
        </div>
        <BulletEditor items={data.observations} onChange={setObservations} placeholder="Agregar observación..." catalog={OBSERVATION_CATALOG} groups={OBSERVATION_GROUPS} showMeta />
      </Card>
    </div>
  );
}
