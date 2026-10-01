import { useState, useCallback } from 'react';
import { ReportType, WizardData, Instrument, UserProfile } from '../../types';
import { WizardProgress, AutoSaveIndicator } from '../../components/SharedComponents';
import { STEP_TITLES, TOTAL_STEPS_BY_TYPE } from './constants';
import { buildInitialData, loadInitialStep } from './defaults';
import { alertField } from './helpers';
import { Update, UpdateDetails } from './types';
import useWizardDraft from './useWizardDraft';
import Step1General from './steps/Step1General';
import type { ClientRecord } from '../../lib/clients';
import Step2Norms from './steps/Step2Norms';
import Step3Inspection from './steps/Step3Inspection';
import Step4Works from './steps/Step4Works';
import Step5Loads from './steps/Step5Loads';
import Step6Tests from './steps/Step6Tests';
import StepPhotos from './steps/StepPhotos';
import StepReview from './steps/StepReview';

interface Props {
  reportType: ReportType;
  user: UserProfile;
  initialData?: Partial<WizardData>;
  profileInstruments: Instrument[];
  clients: ClientRecord[];
  offlineDraftKey?: string;
  onSaveDraft: (data: WizardData, step: number) => Promise<boolean>;
  onFinish: (data: WizardData) => void;
  onBack: () => void;
}

export default function WizardView({ reportType, user, initialData, profileInstruments, clients, offlineDraftKey, onSaveDraft, onFinish, onBack }: Props) {
  const storageKey = offlineDraftKey ? `infoelec-wizard-${offlineDraftKey}` : null;
  const [step, setStep] = useState<number>(() => loadInitialStep(storageKey, reportType));
  const [data, setData] = useState<WizardData>(() => buildInitialData(storageKey, reportType, profileInstruments, initialData));
  const { isOffline, saveState, elapsedLabel, saveNow, dirtyRef } = useWizardDraft({ storageKey, data, step, onSaveDraft });
  const totalSteps = TOTAL_STEPS_BY_TYPE[reportType];
  const stepTitles = STEP_TITLES[reportType];

  const update: Update = useCallback(patch => setData(d => ({ ...d, ...patch })), []);
  const updateDetails: UpdateDetails = useCallback(patch => setData(d => ({ ...d, details: { ...d.details, ...patch } })), []);

  const goTo = (target: number) => {
    if (dirtyRef.current) void saveNow();
    setStep(Math.min(Math.max(1, target), totalSteps));
    window.scrollTo(0, 0);
  };

  const goNext = () => {
    if (step === 1 && !data.projectName.trim()) {
      alertField('El nombre del proyecto es obligatorio.');
      return;
    }
    if (step < totalSteps) goTo(step + 1);
    else onFinish(data);
  };

  const goPrev = () => (step > 1 ? goTo(step - 1) : onBack());

  const getStepContent = () => {
    const common = { data, update, updateDetails };
    if (reportType === 'imagenes') {
      if (step === 1) return <Step1General {...common} reportType={reportType} offline={isOffline} clients={clients} />;
      if (step === 2) return <StepPhotos {...common} userId={user.id} />;
      return <StepReview {...common} reportType={reportType} user={user} onGoToStep={goTo} stepTitles={stepTitles} />;
    }
    const map: Record<string, React.ReactNode> = {
      'Datos generales': <Step1General {...common} reportType={reportType} offline={isOffline} clients={clients} />,
      'Normas e instrumentos': <Step2Norms {...common} reportType={reportType} />,
      'Inspección inicial': <Step3Inspection {...common} userId={user.id} reportType={reportType} />,
      'Observaciones': <Step3Inspection {...common} userId={user.id} reportType={reportType} />,
      'Trabajos': <Step4Works {...common} initialTab="realized" />,
      'Trabajos pendientes': <Step4Works {...common} initialTab="todo" />,
      'Cuadro de cargas': <Step5Loads {...common} userId={user.id} />,
      'Pruebas y ensayos': <Step6Tests {...common} />,
      'Informe fotográfico': <StepPhotos {...common} userId={user.id} />,
      'Revisión final': <StepReview {...common} reportType={reportType} user={user} onGoToStep={goTo} stepTitles={stepTitles} />,
    };
    return map[stepTitles[step - 1]] ?? null;
  };

  const isLastStep = step === totalSteps;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <header className="bg-primary text-white sticky top-0 z-[1001] shadow-md">
        <div className="max-w-3xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between mb-2.5">
            <button onClick={goPrev} className="flex items-center gap-1.5 text-primary-surface/70 hover:text-white text-sm transition-colors">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
              </svg>
              {step === 1 ? 'Salir' : 'Anterior'}
            </button>
            <div className="flex items-center gap-2">
              {isOffline && (
                <div className="flex items-center gap-1 text-xs bg-warning/20 text-warning px-2 py-0.5 rounded-full border border-warning/30">Sin conexión</div>
              )}
              <AutoSaveIndicator elapsed={elapsedLabel} state={saveState} />
            </div>
          </div>
          <WizardProgress current={step} total={totalSteps} stepNames={stepTitles} onJump={goTo} />
        </div>
      </header>

      <main className="flex-1 max-w-3xl mx-auto w-full px-4 py-6 pb-28">{getStepContent()}</main>

      <div className="z-[1000] sticky bottom-0 bg-white border-t border-slate-200 shadow-lg">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            onClick={async () => { if (dirtyRef.current) await saveNow(); onBack(); }}
            className="px-4 py-2.5 text-sm text-slate-500 hover:text-primary border border-slate-200 rounded-xl font-medium transition-colors"
          >
            Guardar y salir
          </button>
          <div className="flex gap-2">
            {step > 1 && (
              <button onClick={goPrev} className="hidden sm:block px-4 py-2.5 text-sm text-primary bg-primary-surface hover:bg-primary-surface/70 rounded-xl font-semibold transition-colors">Anterior</button>
            )}
            <button onClick={goNext} className="px-5 py-2.5 text-sm bg-primary hover:bg-primary-light text-white rounded-xl font-semibold transition-colors flex items-center gap-2">
              {isLastStep ? 'Finalizar informe' : 'Siguiente'}
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                {isLastStep ? <polyline points="20 6 9 17 4 12"/> : <><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></>}
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
