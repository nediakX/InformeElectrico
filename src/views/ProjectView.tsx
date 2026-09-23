import { ReportType } from '../types';

interface Props {
  reportType: ReportType;
  onGenerateReport: () => void;
  onGenerateQuote: () => void;
  onBack: () => void;
}

const labels: Record<ReportType, { title: string; description: string }> = {
  verificacion: { title: 'Proyecto de verificación eléctrica', description: 'Tu estructura está lista. Completa el informe técnico o prepara una propuesta clara para tu cliente.' },
  inicial: { title: 'Proyecto de levantamiento inicial', description: 'Organiza el diagnóstico, define el alcance y convierte el levantamiento en una propuesta profesional.' },
  imagenes: { title: 'Proyecto de registro fotográfico', description: 'Centraliza la evidencia del trabajo y prepara una entrega que tu cliente pueda entender.' },
};

export default function ProjectView({ reportType, onGenerateReport, onGenerateQuote, onBack }: Props) {
  const copy = labels[reportType];
  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-primary text-white shadow-md">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4">
          <button onClick={onBack} className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-light/50 hover:bg-primary-light" aria-label="Volver">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/><path d="M9 12h12"/></svg>
          </button>
          <div><p className="text-sm font-bold">Proyecto activo</p><p className="text-xs text-primary-surface/60">La plantilla ya es tu espacio de trabajo</p></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-8 max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-accent-dark">Nuevo proyecto</span>
          <h1 className="mt-2 text-3xl font-black text-slate-900">{copy.title}</h1>
          <p className="mt-3 text-slate-500">{copy.description}</p>
        </div>
        <section className="grid gap-5 md:grid-cols-2">
          <button onClick={onGenerateReport} className="group rounded-2xl border border-primary/15 bg-primary p-6 text-left text-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
            <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-primary-dark"><svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg></div>
            <p className="text-xl font-bold">Generar informe</p><p className="mt-2 text-sm text-primary-surface/70">Completa los datos técnicos y entrega un documento Word o PDF listo para presentar.</p>
            <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-accent">Continuar al informe <span className="transition group-hover:translate-x-1">→</span></span>
          </button>
          <button onClick={onGenerateQuote} className="group rounded-2xl border border-accent/30 bg-white p-6 text-left shadow-sm transition hover:-translate-y-1 hover:border-accent hover:shadow-xl">
            <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-xl bg-accent/15 text-accent-dark"><svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h5M8 16h8"/></svg></div>
            <p className="text-xl font-bold text-slate-900">Generar cotización del proyecto</p><p className="mt-2 text-sm text-slate-500">Se creará dentro del mismo proyecto para compartir cliente, dirección e informe técnico.</p>
            <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-accent-dark">Preparar propuesta <span className="transition group-hover:translate-x-1">→</span></span>
          </button>
        </section>
      </main>
    </div>
  );
}
