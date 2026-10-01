import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { saveAs } from 'file-saver';
import { Instrument, Quote, Report, ReportStatus, ReportType, UserProfile, WizardData } from './types';
import LoginView from './views/LoginView';
import DashboardView from './views/DashboardView';
import TemplateSelectView from './views/TemplateSelectView';
import WizardView from './views/wizard/WizardView';
import ExportModal, { ExportAction } from './views/ExportModal';
import ProfileView from './views/ProfileView';
import ProjectView from './views/ProjectView';
import QuoteFormView from './views/QuoteFormView';
import ResetPasswordView from './views/ResetPasswordView';
import { ToastContainer, ToastItem, ToastType } from './components/Toast';
import { supabase } from './lib/supabase';
import { CompanyData, fetchInstruments, fetchProfile } from './lib/auth';
import { createReport, deleteReport, duplicateReport, fetchReports, updateReport } from './lib/reports';
import type { ExportOptions } from './lib/export';
import { buildIssuer } from './lib/company';
import { deleteQuote, fetchQuotes, quotesStoredLocally } from './lib/quotes';
import { clearLocalDrafts, useIdleTimeout } from './lib/security';
import { buildClientDirectory } from './lib/clients';
import SendEmailModal from './components/SendEmailModal';

type View = 'login' | 'reset' | 'dashboard' | 'template' | 'project' | 'quote' | 'wizard' | 'profile';

/** Cierre de sesión automático tras este tiempo sin actividad. */
const IDLE_TIMEOUT_MS = 30 * 60_000;

// Se leen UNA sola vez, al cargar el módulo, antes de que el cliente de Supabase
// procese y limpie el hash de la URL.
const INITIAL_HASH = typeof window !== 'undefined' ? window.location.hash : '';
const CAME_FROM_EMAIL_CONFIRMATION = INITIAL_HASH.includes('type=signup');
const CAME_FROM_RECOVERY = INITIAL_HASH.includes('type=recovery');

export default function App() {
  const [booting, setBooting] = useState(true);
  const [view, setView] = useState<View>(CAME_FROM_RECOVERY ? 'reset' : 'login');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [company, setCompany] = useState<CompanyData | null>(null);
  const [profileInstruments, setProfileInstruments] = useState<Instrument[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<ReportType | null>(null);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [exportingReportId, setExportingReportId] = useState<string | null>(null);
  const [quotingReportId, setQuotingReportId] = useState<string | null>(null);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  // Cambia solo al ABRIR una cotización; guardarla no debe recrear el formulario (cerraría el envío por correo).
  const [quoteFormKey, setQuoteFormKey] = useState(0);
  const [emailing, setEmailing] = useState<{ reportId: string; format: 'pdf' | 'docx'; options: ExportOptions } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  // Id del borrador en curso (informe nuevo que ya se guardó al menos una vez)
  const [draftId, setDraftId] = useState<string | null>(null);
  const draftIdRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  const pendingSaveRef = useRef<{ data: WizardData; step: number } | null>(null);
  const recoveryRef = useRef(CAME_FROM_RECOVERY);
  const loadedUserRef = useRef<string | null>(null);
  const profileNoticeUserRef = useRef<string | null>(null);
  const pendingEmailConfirmedToastRef = useRef(CAME_FROM_EMAIL_CONFIRMATION);

  const showToast = useCallback((message: string, type: ToastType = 'info', action?: ToastItem['action']) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts(ts => [...ts, { id, message, type, action }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(ts => ts.filter(t => t.id !== id));
  }, []);

  const loadData = useCallback(async (userId: string) => {
    setLoadingReports(true);
    try {
      const [loadedReports, loadedQuotes, loadedInstruments] = await Promise.all([
        fetchReports(),
        fetchQuotes(userId).catch(() => [] as Quote[]),
        fetchInstruments().catch(() => [] as Instrument[]),
      ]);
      setReports(loadedReports);
      setQuotes(loadedQuotes);
      setProfileInstruments(loadedInstruments);
    } catch (e) {
      showToast(`No se pudieron cargar los informes: ${(e as Error).message}`, 'error');
    } finally {
      setLoadingReports(false);
    }
  }, [showToast]);

  // ---- Sesión: al cargar y ante cualquier cambio de auth ----
  useEffect(() => {
    let active = true;

    const applySession = async (userId: string | null, email?: string) => {
      // supabase-js vuelve a emitir SIGNED_IN al regresar a la pestaña: si es el mismo
      // usuario ya cargado, no se recarga todo (evita parpadeos y consultas extra).
      if (userId && userId === loadedUserRef.current) {
        if (recoveryRef.current) setView('reset');
        return;
      }
      if (!userId) {
        loadedUserRef.current = null;
        if (!active) return;
        setUser(null);
        setCompany(null);
        setReports([]);
        setQuotes([]);
        setView(v => (v === 'reset' ? v : 'login'));
        setBooting(false);
        return;
      }
      try {
        const profileData = await fetchProfile(userId, email);
        const { user: profile } = profileData;
        if (!active) return;
        loadedUserRef.current = userId;
        setUser(profile);
        setCompany(profileData.company);
        if (pendingEmailConfirmedToastRef.current) {
          pendingEmailConfirmedToastRef.current = false;
          showToast('¡Tu correo fue confirmado! Bienvenido a InfoElec.', 'success');
          window.history.replaceState(null, '', window.location.pathname);
        }
        const profileNeedsUpdate = !profile.name.trim() || !profile.rut.trim() || !profile.company.trim() || !profileData.company.rut.trim();
        if (profileNeedsUpdate && profileNoticeUserRef.current !== userId && !recoveryRef.current) {
          profileNoticeUserRef.current = userId;
          showToast('Completa tus datos personales y de empresa desde Mi perfil: aparecen en informes y cotizaciones.', 'warning', {
            label: 'Completar datos',
            onClick: () => setView('profile'),
          });
        }
        // Tras abrir el enlace de recuperación, la persona DEBE definir una contraseña nueva.
        setView(v => (recoveryRef.current ? 'reset' : v === 'login' ? 'dashboard' : v));
        await loadData(userId);
      } catch (e) {
        loadedUserRef.current = null; // permite reintentar en el próximo evento de sesión
        if (active) showToast(`Error al cargar el perfil: ${(e as Error).message}`, 'error');
      } finally {
        if (active) setBooting(false);
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        recoveryRef.current = true;
        setView('reset');
      }
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'PASSWORD_RECOVERY') {
        // Se difiere para no llamar a Supabase dentro del callback (evita bloqueos del cliente).
        setTimeout(() => applySession(session?.user.id ?? null, session?.user.email ?? undefined), 0);
      } else if (event === 'SIGNED_OUT') {
        applySession(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadData, showToast]);

  const handleLogout = useCallback(async (reason?: string) => {
    if (navigator.onLine) clearLocalDrafts();
    try {
      await supabase.auth.signOut();
    } catch {
      // Aunque falle la llamada, se limpia el estado local.
    }
    setUser(null);
    setCompany(null);
    setReports([]);
    setQuotes([]);
    setView('login');
    if (reason) showToast(reason, 'info');
  }, [showToast]);

  useIdleTimeout(
    Boolean(user) && view !== 'login' && view !== 'reset',
    IDLE_TIMEOUT_MS,
    () => void handleLogout('Por seguridad cerramos tu sesión tras 30 minutos sin actividad.'),
    () => showToast('Tu sesión se cerrará en 1 minuto por inactividad.', 'warning'),
  );

  const handleSelectTemplate = (type: ReportType) => {
    setSelectedTemplate(type);
    setEditingReportId(null);
    setDraftId(null);
    draftIdRef.current = null;
    setView('project');
  };

  const handleEditReport = (id: string) => {
    const r = reports.find(x => x.id === id);
    if (!r) return;
    setSelectedTemplate(r.type);
    setEditingReportId(id);
    setDraftId(null);
    draftIdRef.current = null;
    setView('wizard');
  };

  // ---- Autoguardado del wizard (con cola: nunca se pierde el último cambio) ----
  const handleSaveDraft = useCallback(async (data: WizardData, step: number): Promise<boolean> => {
    if (!user) return false;
    if (savingRef.current) {
      pendingSaveRef.current = { data, step };
      return true;
    }
    savingRef.current = true;
    let ok = true;
    try {
      let next: { data: WizardData; step: number } | null = { data, step };
      while (next) {
        pendingSaveRef.current = null;
        const payload = { ...wizardDataToReport(next.data), wizardStep: next.step, coverPhotoUrl: next.data.photos[0]?.url };
        const targetId = editingReportId ?? draftIdRef.current;
        if (targetId) {
          const saved = await updateReport(targetId, payload);
          setReports(rs => rs.map(r => (r.id === saved.id ? saved : r)));
        } else {
          const saved = await createReport(user.id, { ...payload, type: selectedTemplate!, status: 'borrador', exportHistory: [] });
          draftIdRef.current = saved.id;
          setDraftId(saved.id);
          setReports(rs => [saved, ...rs]);
        }
        next = pendingSaveRef.current;
      }
    } catch (e) {
      ok = false;
      if (navigator.onLine) showToast(`No se pudo guardar: ${(e as Error).message}`, 'error');
    } finally {
      savingRef.current = false;
    }
    return ok;
  }, [user, editingReportId, selectedTemplate, showToast]);

  const handleFinishWizard = async (data: WizardData) => {
    if (!user) return;
    const payload = { ...wizardDataToReport(data), status: 'finalizado' as ReportStatus, wizardStep: 8, coverPhotoUrl: data.photos[0]?.url };
    // Si hay un autoguardado en curso (por ejemplo, el que crea el borrador), se espera
    // a que termine para no crear el informe dos veces.
    for (let i = 0; i < 100 && savingRef.current; i += 1) await new Promise(r => setTimeout(r, 100));
    pendingSaveRef.current = null;
    try {
      const targetId = editingReportId ?? draftIdRef.current;
      const saved = targetId
        ? await updateReport(targetId, payload)
        : await createReport(user.id, { ...payload, type: selectedTemplate!, exportHistory: [] });

      setReports(rs => (rs.some(r => r.id === saved.id) ? rs.map(r => (r.id === saved.id ? saved : r)) : [saved, ...rs]));
      setDraftId(null);
      draftIdRef.current = null;
      setEditingReportId(null);
      setExportingReportId(saved.id);
      setView('dashboard');
      showToast('Informe finalizado correctamente', 'success');
    } catch (e) {
      showToast(`No se pudo finalizar el informe: ${(e as Error).message}`, 'error');
    }
  };

  const handleDeleteReports = async (ids: string[]) => {
    const previousReports = reports;
    setReports(current => current.filter(report => !ids.includes(report.id)));
    try {
      await Promise.all(ids.map(id => deleteReport(id)));
      if (user) {
        const related = quotes.filter(q => ids.includes(q.reportId));
        await Promise.all(related.map(q => deleteQuote(user.id, q.id)));
        setQuotes(qs => qs.filter(q => !ids.includes(q.reportId)));
      }
      const single = previousReports.find(r => r.id === ids[0]);
      showToast(ids.length === 1 ? `"${single?.projectName || 'Informe'}" eliminado` : `${ids.length} informes eliminados`, 'info');
    } catch (e) {
      setReports(previousReports);
      showToast(`No se pudieron eliminar: ${(e as Error).message}`, 'error');
    }
  };

  const handleChangeStatus = async (id: string, status: ReportStatus) => {
    const labels: Record<ReportStatus, string> = { borrador: 'borrador', revision: 'en revisión', finalizado: 'finalizado', exportado: 'exportado' };
    try {
      const saved = await updateReport(id, { status });
      setReports(rs => rs.map(r => (r.id === id ? saved : r)));
      showToast(`Estado actualizado: ${labels[status]}`, 'success');
    } catch (e) {
      showToast(`No se pudo cambiar el estado: ${(e as Error).message}`, 'error');
    }
  };

  const handleDuplicateReport = async (id: string) => {
    const r = reports.find(x => x.id === id);
    if (!r || !user) return;
    try {
      const copy = await duplicateReport(user.id, r);
      setReports(rs => [copy, ...rs]);
      showToast('Informe duplicado como borrador', 'success');
    } catch (e) {
      showToast(`No se pudo duplicar: ${(e as Error).message}`, 'error');
    }
  };

  const handleStartQuote = async (reportId?: string, quoteId?: string) => {
    let project = reportId ? reports.find(report => report.id === reportId) : undefined;
    if (!project && user && selectedTemplate) {
      try {
        project = await createReport(user.id, {
          type: selectedTemplate,
          status: 'borrador',
          projectName: 'Nuevo proyecto',
          date: new Date().toISOString().slice(0, 10),
          exportHistory: [],
        });
        setReports(rs => [project!, ...rs]);
      } catch (e) {
        showToast(`No se pudo crear el proyecto: ${(e as Error).message}`, 'error');
        return;
      }
    }
    if (!project) return;
    setQuotingReportId(project.id);
    setEditingQuoteId(quoteId ?? quotes.find(q => q.reportId === project!.id)?.id ?? null);
    setQuoteFormKey(k => k + 1);
    setSelectedTemplate(project.type);
    setView('quote');
  };

  const handleExport = async (report: Report, format: 'pdf' | 'docx', options: ExportOptions, action: ExportAction) => {
    // Las librerías de Word/PDF se cargan solo al exportar (la app abre más rápido).
    const { buildReportFile } = await import('./lib/export');
    const { blob, filename } = await buildReportFile(report, buildIssuer(user, company), format, options);
    if (action === 'share') {
      const file = new File([blob], filename, { type: blob.type });
      let shared = false;
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: report.projectName || 'Informe eléctrico' });
          shared = true;
        } catch (e) {
          // Si la persona cancela, no se registra nada. Si el navegador rechaza por
          // haber pasado mucho tiempo desde el clic (NotAllowedError), se descarga.
          if ((e as Error).name === 'AbortError') throw e;
        }
      }
      if (!shared) {
        saveAs(blob, filename);
        showToast('No se pudo abrir el menú de compartir: se descargó el documento.', 'info');
      }
    } else {
      saveAs(blob, filename);
    }
    const history = [...report.exportHistory, {
      version: `1.${report.exportHistory.length}`,
      format,
      date: new Date().toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }),
      filename,
    }];
    try {
      const saved = await updateReport(report.id, { status: 'exportado', exportHistory: history });
      setReports(rs => rs.map(r => (r.id === saved.id ? saved : r)));
      showToast(`Informe exportado como ${format.toUpperCase()}`, 'success');
    } catch (e) {
      showToast(`No se pudo registrar la exportación: ${(e as Error).message}`, 'error');
    }
  };

  // Directorio de clientes de esta cuenta (solo datos propios ya registrados).
  const clientDirectory = useMemo(() => buildClientDirectory(reports, quotes), [reports, quotes]);

  const emailingReport = emailing ? reports.find(r => r.id === emailing.reportId) : undefined;
  const exportingReport = exportingReportId ? reports.find(r => r.id === exportingReportId) : null;
  const quotingReport = quotingReportId ? reports.find(r => r.id === quotingReportId) : undefined;

  const wizardSource =
    editingReportId ? reports.find(r => r.id === editingReportId) :
    draftId         ? reports.find(r => r.id === draftId)         : undefined;
  const wizardInitialData = wizardSource ? reportToWizardData(wizardSource) : undefined;

  if (booting && view !== 'reset') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-slate-400" role="status">
          <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-sm">Cargando tu sesión…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {view === 'login' && <LoginView showToast={showToast} />}

      {view === 'reset' && (
        <ResetPasswordView
          email={user?.email}
          showToast={showToast}
          onDone={() => {
            recoveryRef.current = false;
            window.history.replaceState(null, '', window.location.pathname);
            setView(user ? 'dashboard' : 'login');
          }}
          onCancel={() => {
            recoveryRef.current = false;
            void handleLogout();
          }}
        />
      )}

      {view === 'dashboard' && user && (
        <DashboardView
          user={user}
          reports={reports}
          quotes={quotes}
          instruments={profileInstruments}
          loading={loadingReports}
          quotesLocal={quotesStoredLocally()}
          onNewReport={() => setView('template')}
          onEditReport={handleEditReport}
          onExportReport={id => setExportingReportId(id)}
          onQuoteReport={(id, quoteId) => void handleStartQuote(id, quoteId)}
          onDeleteReports={handleDeleteReports}
          onChangeStatus={handleChangeStatus}
          onDuplicateReport={handleDuplicateReport}
          onProfile={() => setView('profile')}
          onLogout={() => void handleLogout()}
        />
      )}

      {view === 'template' && (
        <TemplateSelectView onSelect={handleSelectTemplate} onBack={() => setView('dashboard')} />
      )}

      {view === 'project' && selectedTemplate && (
        <ProjectView
          reportType={selectedTemplate}
          onGenerateReport={() => setView('wizard')}
          onGenerateQuote={() => void handleStartQuote()}
          onBack={() => setView('template')}
        />
      )}

      {view === 'quote' && quotingReport && user && (
        <QuoteFormView
          key={`${quotingReport.id}-${quoteFormKey}`}
          report={quotingReport}
          user={user}
          issuer={buildIssuer(user, company)}
          quote={quotes.find(q => q.id === editingQuoteId) ?? null}
          allQuotes={quotes}
          clients={clientDirectory}
          showToast={showToast}
          onSaved={saved => {
            setQuotes(qs => [saved, ...qs.filter(q => q.id !== saved.id)]);
            setEditingQuoteId(saved.id);
          }}
          onBack={() => setView('dashboard')}
        />
      )}

      {view === 'wizard' && selectedTemplate && user && (
        <WizardView
          reportType={selectedTemplate}
          user={user}
          initialData={wizardInitialData}
          profileInstruments={profileInstruments}
          clients={clientDirectory}
          offlineDraftKey={`${user.id}-${editingReportId ?? draftId ?? `nuevo-${selectedTemplate}`}`}
          onSaveDraft={handleSaveDraft}
          onFinish={handleFinishWizard}
          onBack={() => setView('dashboard')}
        />
      )}

      {view === 'profile' && user && (
        <ProfileView
          user={user}
          onUpdate={(u, c, instruments) => {
            setUser(u);
            setCompany(c);
            if (instruments) setProfileInstruments(instruments);
          }}
          onBack={() => setView('dashboard')}
          showToast={showToast}
          onAccountDeleted={() => void handleLogout()}
          onSignedOutEverywhere={() => void handleLogout('Cerraste la sesión en todos tus dispositivos.')}
        />
      )}

      {exportingReport && (
        <ExportModal
          report={exportingReport}
          onClose={() => setExportingReportId(null)}
          onExport={(format, options, action) => handleExport(exportingReport, format, options, action)}
          onEmail={(format, options) => { setEmailing({ reportId: exportingReport.id, format, options }); setExportingReportId(null); }}
        />
      )}

      {emailingReport && emailing && (
        <SendEmailModal
          kind="informe"
          title={emailingReport.projectName || 'Informe eléctrico'}
          reportId={emailingReport.id}
          defaultTo={quotes.find(q => q.reportId === emailingReport.id && q.data.client.email)?.data.client.email ?? ''}
          defaultSubject={`Informe técnico – ${emailingReport.projectName || 'Instalación eléctrica'}`}
          defaultMessage={`Estimado(a) ${emailingReport.client || 'cliente'}:\n\nAdjuntamos el informe técnico de la instalación eléctrica ubicada en ${[emailingReport.address, emailingReport.commune].filter(Boolean).join(', ') || 'la dirección indicada'}.\n\nQuedamos atentos a cualquier consulta.\n\nSaludos cordiales,`}
          formats={emailing.format === 'docx' ? [{ id: 'docx', label: 'Word' }, { id: 'pdf', label: 'PDF' }] : [{ id: 'pdf', label: 'PDF' }, { id: 'docx', label: 'Word' }]}
          buildFile={async format => {
            const { buildReportFile } = await import('./lib/export');
            return buildReportFile(emailingReport, buildIssuer(user, company), format as 'pdf' | 'docx', emailing.options);
          }}
          onSent={() => showToast('Informe enviado por correo.', 'success')}
          onClose={() => setEmailing(null)}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

function wizardDataToReport(data: WizardData): Omit<Report, 'id' | 'type' | 'status' | 'lastSaved' | 'exportHistory' | 'wizardStep' | 'coverPhotoUrl'> {
  return {
    projectName: data.projectName,
    objective: data.objective,
    scope: data.scope,
    address: data.address,
    commune: data.commune,
    region: data.region,
    utmX: data.utmX,
    utmY: data.utmY,
    client: data.client,
    clientRut: data.clientRut,
    installationType: data.installationType,
    voltageLevel: data.voltageLevel,
    date: data.date,
    norms: data.norms,
    instruments: data.instruments,
    observations: data.observations,
    worksRealized: data.worksRealized,
    worksPending: data.worksPending,
    worksTodo: data.worksTodo,
    tests: data.tests,
    photos: data.photos,
    plantPhotoUrl: data.plantPhotoUrl,
    schemaUrl: data.schemaUrl,
    calcUrl: data.calcUrl,
    details: data.details,
  };
}

function reportToWizardData(report: Report): Partial<WizardData> {
  return {
    projectName: report.projectName,
    objective: report.objective ?? '',
    scope: report.scope ?? '',
    installationType: report.installationType,
    voltageLevel: report.voltageLevel ?? 'Baja tensión',
    client: report.client,
    clientRut: report.clientRut || '',
    address: report.address,
    commune: report.commune,
    region: report.region,
    utmX: report.utmX,
    utmY: report.utmY,
    date: report.date,
    norms: report.norms,
    instruments: report.instruments.length ? report.instruments : undefined,
    observations: report.observations,
    worksRealized: report.worksRealized,
    worksPending: report.worksPending,
    worksTodo: report.worksTodo,
    tests: report.tests.length ? report.tests : undefined,
    photos: report.photos,
    plantPhotoUrl: report.plantPhotoUrl ?? '',
    schemaUrl: report.schemaUrl ?? '',
    calcUrl: report.calcUrl ?? '',
    details: report.details ?? {},
  };
}
