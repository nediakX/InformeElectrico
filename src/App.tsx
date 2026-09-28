import { useState, useCallback, useEffect, useRef } from 'react';
import { Report, ReportStatus, ReportType, UserProfile, WizardData } from './types';
import LoginView from './views/LoginView';
import DashboardView from './views/DashboardView';
import TemplateSelectView from './views/TemplateSelectView';
import WizardView from './views/WizardView';
import ExportModal from './views/ExportModal';
import ProfileView from './views/ProfileView';
import ProjectView from './views/ProjectView';
import QuoteFormView from './views/QuoteFormView';
import { ToastContainer, ToastItem, ToastType } from './components/Toast';
import { supabase } from './lib/supabase';
import { fetchProfile } from './lib/auth';
import { createReport, deleteReport, duplicateReport, fetchReports, updateReport } from './lib/reports';
import { exportReport } from './lib/export';

type View = 'login' | 'dashboard' | 'template' | 'project' | 'quote' | 'wizard' | 'profile';

// Se lee UNA sola vez, al cargar el módulo, antes de que el cliente de Supabase
// procese y limpie el hash de la URL. Así sabemos si esta carga de la página
// viene del link "Confirmar mi correo" del email, para mostrar un aviso propio
// en vez de dejar que la persona caiga en el login sin ninguna explicación.
const CAME_FROM_EMAIL_CONFIRMATION =
  typeof window !== 'undefined' && window.location.hash.includes('type=signup');

export default function App() {
  const [booting, setBooting] = useState(true);
  const [view, setView] = useState<View>('login');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<ReportType | null>(null);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [exportingReportId, setExportingReportId] = useState<string | null>(null);
  const [quotingReportId, setQuotingReportId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  // Id del borrador en curso (informe nuevo que ya se guardó al menos una vez)
  const [draftId, setDraftId] = useState<string | null>(null);
  const draftIdRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  const profileNoticeUserRef = useRef<string | null>(null);
  const pendingEmailConfirmedToastRef = useRef(CAME_FROM_EMAIL_CONFIRMATION);

  const showToast = useCallback((message: string, type: ToastType = 'info', action?: ToastItem['action']) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts(ts => [...ts, { id, message, type, action }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(ts => ts.filter(t => t.id !== id));
  }, []);

  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    try {
      setReports(await fetchReports());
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
      if (!userId) {
        if (!active) return;
        setUser(null);
        setReports([]);
        setView('login');
        setBooting(false);
        return;
      }
      try {
        const profileData = await fetchProfile(userId, email);
        const { user: profile } = profileData;
        if (!active) return;
        setUser(profile);
        if (pendingEmailConfirmedToastRef.current) {
          pendingEmailConfirmedToastRef.current = false;
          showToast('¡Tu correo fue confirmado! Bienvenido a InfoElec.', 'success');
          // Limpia el #access_token=...&type=signup de la barra de direcciones.
          window.history.replaceState(null, '', window.location.pathname);
        }
        const profileNeedsUpdate = !profile.name.trim() || !profile.rut.trim() || !profile.company.trim() || !profileData.company.rut.trim();
        if (profileNeedsUpdate && profileNoticeUserRef.current !== userId) {
          profileNoticeUserRef.current = userId;
          showToast('Completa o actualiza tus datos personales y de empresa desde Mi perfil.', 'warning', {
            label: 'Completar datos',
            onClick: () => setView('profile'),
          });
        }
        setView(v => (v === 'login' ? 'dashboard' : v));
        await loadReports();
      } catch (e) {
        if (active) showToast(`Error al cargar el perfil: ${(e as Error).message}`, 'error');
      } finally {
        if (active) setBooting(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      applySession(data.session?.user.id ?? null, data.session?.user.email ?? undefined);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        applySession(session?.user.id ?? null, session?.user.email ?? undefined);
      } else if (event === 'SIGNED_OUT') {
        applySession(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadReports, showToast]);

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

  // ---- Autoguardado del wizard ----
  const handleSaveDraft = useCallback(async (data: WizardData, step: number) => {
    if (!user) return;
    if (savingRef.current) return; // evita choques entre autoguardados
    savingRef.current = true;

    const payload = {
      ...wizardDataToReport(data),
      wizardStep: step,
      coverPhotoUrl: data.photos[0]?.url,
    };

    try {
      const targetId = editingReportId ?? draftIdRef.current;
      if (targetId) {
        const saved = await updateReport(targetId, payload);
        setReports(rs => rs.map(r => (r.id === saved.id ? saved : r)));
      } else {
        const saved = await createReport(user.id, {
          ...payload,
          type: selectedTemplate!,
          status: 'borrador',
          exportHistory: [],
        });
        draftIdRef.current = saved.id;
        setDraftId(saved.id);
        setReports(rs => [saved, ...rs]);
      }
    } catch (e) {
      showToast(`No se pudo guardar: ${(e as Error).message}`, 'error');
    } finally {
      savingRef.current = false;
    }
  }, [user, editingReportId, selectedTemplate, showToast]);

  const handleFinishWizard = async (data: WizardData) => {
    if (!user) return;
    const payload = {
      ...wizardDataToReport(data),
      status: 'finalizado' as ReportStatus,
      wizardStep: 8,
      coverPhotoUrl: data.photos[0]?.url,
    };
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

  const handleDeleteReport = async (id: string) => {
    const r = reports.find(x => x.id === id);
    const prev = reports;
    setReports(rs => rs.filter(x => x.id !== id));
    try {
      await deleteReport(id);
      showToast(`"${r?.projectName || 'Informe'}" eliminado`, 'info');
    } catch (e) {
      setReports(prev);
      showToast(`No se pudo eliminar: ${(e as Error).message}`, 'error');
    }
  };

  const handleDeleteReports = async (ids: string[]) => {
    const previousReports = reports;
    setReports(current => current.filter(report => !ids.includes(report.id)));
    try {
      await Promise.all(ids.map(id => deleteReport(id)));
      showToast(`${ids.length} informes eliminados`, 'info');
    } catch (e) {
      setReports(previousReports);
      showToast(`No se pudieron eliminar todos los informes: ${(e as Error).message}`, 'error');
    }
  };

  const handleChangeStatus = async (id: string, status: ReportStatus) => {
    const labels: Record<ReportStatus, string> = {
      borrador: 'borrador', revision: 'en revisión', finalizado: 'finalizado', exportado: 'exportado',
    };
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

  const handleStartQuote = async (id?: string) => {
    let project = id ? reports.find(report => report.id === id) : undefined;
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
    setSelectedTemplate(project.type);
    setView('quote');
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setReports([]);
    setView('login');
  };

  const exportingReport = exportingReportId ? reports.find(r => r.id === exportingReportId) : null;

  const wizardSource =
    editingReportId ? reports.find(r => r.id === editingReportId) :
    draftId         ? reports.find(r => r.id === draftId)         : undefined;
  const wizardInitialData = wizardSource ? reportToWizardData(wizardSource) : undefined;

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-slate-400">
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

      {view === 'dashboard' && user && (
        <DashboardView
          user={user}
          reports={reports}
          loading={loadingReports}
          onNewReport={() => setView('template')}
          onEditReport={handleEditReport}
          onExportReport={id => setExportingReportId(id)}
          onQuoteReport={id => void handleStartQuote(id)}
          onDeleteReport={handleDeleteReport}
          onDeleteReports={handleDeleteReports}
          onChangeStatus={handleChangeStatus}
          onDuplicateReport={handleDuplicateReport}
          onProfile={() => setView('profile')}
          onLogout={handleLogout}
        />
      )}

      {view === 'template' && (
        <TemplateSelectView
          onSelect={handleSelectTemplate}
          onBack={() => setView('dashboard')}
        />
      )}

      {view === 'project' && selectedTemplate && (
        <ProjectView
          reportType={selectedTemplate}
          onGenerateReport={() => setView('wizard')}
          onGenerateQuote={() => void handleStartQuote()}
          onBack={() => setView('template')}
        />
      )}

      {view === 'quote' && selectedTemplate && (
        <QuoteFormView
          report={reports.find(report => report.id === quotingReportId)!}
          onBack={() => setView('dashboard')}
          onSaved={() => setView('dashboard')}
        />
      )}

      {view === 'wizard' && selectedTemplate && (
        <WizardView
          reportType={selectedTemplate}
          initialData={wizardInitialData}
          offlineDraftKey={`${user?.id ?? 'local'}-${editingReportId ?? draftId ?? `nuevo-${selectedTemplate}`}`}
          onSaveDraft={handleSaveDraft}
          onFinish={handleFinishWizard}
          onBack={() => setView('dashboard')}
        />
      )}

      {view === 'profile' && user && (
        <ProfileView
          user={user}
          onUpdate={u => setUser(u)}
          onBack={() => setView('dashboard')}
          showToast={showToast}
          onAccountDeleted={handleLogout}
        />
      )}

      {exportingReport && (
        <ExportModal
          report={exportingReport}
          onClose={() => setExportingReportId(null)}
          onExport={async (format, options) => {
            await exportReport(exportingReport, user!, format, options);
            const history = [...exportingReport.exportHistory, {
              version: `1.${exportingReport.exportHistory.length}`,
              format,
              date: new Date().toLocaleDateString('es-CL'),
              filename: `${options.filename}.${format}`,
            }];
            try {
              const saved = await updateReport(exportingReport.id, { status: 'exportado', exportHistory: history });
              setReports(rs => rs.map(r => (r.id === saved.id ? saved : r)));
              showToast(`Informe exportado como ${format.toUpperCase()}`, 'success');
            } catch (e) {
              showToast(`No se pudo registrar la exportación: ${(e as Error).message}`, 'error');
            }
            setExportingReportId(null);
          }}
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
  };
}