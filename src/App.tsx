import { useState, useCallback } from 'react';
import { Report, ReportStatus, ReportType, UserProfile, WizardData } from './types';
import LoginView from './views/LoginView';
import DashboardView from './views/DashboardView';
import TemplateSelectView from './views/TemplateSelectView';
import WizardView from './views/WizardView';
import ExportModal from './views/ExportModal';
import ProfileView from './views/ProfileView';
import { ToastContainer, ToastItem, ToastType } from './components/Toast';

type View = 'login' | 'dashboard' | 'template' | 'wizard' | 'profile';

const MOCK_REPORTS: Report[] = [
  {
    id: '1',
    type: 'verificacion',
    status: 'finalizado',
    projectName: 'Edificio de Oficinas Apatitas',
    address: 'Av. Apoquindo 3000, Piso 5',
    commune: 'Las Condes',
    city: 'Santiago',
    region: 'Región Metropolitana',
    utmX: '354.821',
    utmY: '6.296.445',
    client: 'Inmobiliaria Apatitas SpA',
    clientRut: '76.234.567-8',
    installationType: 'Edificio de oficinas',
    date: '2024-03-15',
    norms: ['RIC N°1', 'RIC N°5', 'DS 8/2019', 'NCh Elec 4/2003'],
    instruments: [],
    observations: [
      { id: 'o1', text: 'Tablero general sin tapa de protección, incumpliendo RIC N°1 Art. 4.2.1', group: '' },
      { id: 'o2', text: 'Circuitos sin identificación normativa, incumpliendo RIC N°1 Art. 4.2.8', group: '' },
      { id: 'o3', text: 'Sistema de puesta a tierra deficiente, resistencia > 25 Ω', group: '' },
    ],
    worksRealized: [
      { id: 'wr1', text: 'Cambio completo de alimentadores en tablero principal (3×35 mm² Cu)', group: 'Alimentador y subalimentador' },
      { id: 'wr2', text: 'Instalación de interruptores diferenciales 30 mA en todos los circuitos de enchufes', group: 'Tableros' },
      { id: 'wr3', text: 'Sistema de puesta a tierra con electrodo 5/8" × 1.80 m, conductor 35 mm² Cu desnudo', group: 'Puesta a tierra' },
    ],
    worksPending: [],
    worksTodo: [],
    tests: [
      { id: 't1', type: 'continuidad', label: 'Continuidad de conductores', value: '0.08', unit: 'Ω', methodology: '', status: 'cumple' },
      { id: 't2', type: 'aislacion', label: 'Resistencia de aislamiento', value: '>999', unit: 'MΩ', methodology: '', status: 'cumple' },
      { id: 't3', type: 'tierra', label: 'Resistencia de puesta a tierra', value: '3.7', unit: 'Ω', methodology: '', status: 'cumple' },
      { id: 't4', type: 'bucle', label: 'Impedancia de bucle de falla', value: '145', unit: 'mΩ', methodology: '', status: 'cumple' },
      { id: 't5', type: 'diferencial', label: 'Verificación de diferenciales', value: '18', unit: 'ms', methodology: '', status: 'cumple' },
    ],
    photos: [
      { id: 'p1', url: 'https://picsum.photos/seed/elec1/800/600', caption: 'TABLERO GENERAL / ESTADO INICIAL', order: 0 },
      { id: 'p2', url: 'https://picsum.photos/seed/elec2/800/600', caption: 'TABLERO DE HABITACIONES / CAMBIO DE ALIMENTADORES', order: 1 },
      { id: 'p3', url: 'https://picsum.photos/seed/elec3/800/600', caption: 'SISTEMA PUESTA A TIERRA EN CÁMARA DE REGISTRO', order: 2 },
      { id: 'p4', url: 'https://picsum.photos/seed/elec4/800/600', caption: 'EMPALME AÉREO / VISTA EXTERIOR EDIFICIO', order: 3 },
    ],
    coverPhotoUrl: 'https://picsum.photos/seed/build1/400/250',
    lastSaved: '2024-03-15T14:30:00Z',
    exportHistory: [
      { version: '1.0', format: 'docx', date: '2024-03-15', filename: 'informe_apatitas_v1.0.docx' },
      { version: '1.1', format: 'pdf', date: '2024-03-16', filename: 'informe_apatitas_v1.1.pdf' },
    ],
    wizardStep: 8,
  },
  {
    id: '2',
    type: 'verificacion',
    status: 'exportado',
    projectName: 'Casa Habitacional Diego de Almagro',
    address: 'Diego de Almagro 1234',
    commune: 'Santiago',
    city: 'Santiago',
    region: 'Región Metropolitana',
    utmX: '346.432',
    utmY: '6.293.210',
    client: 'Familia Rodríguez Pérez',
    clientRut: '15.678.901-2',
    installationType: 'Casa habitación',
    date: '2024-02-28',
    norms: ['RIC N°1', 'DS 8/2019'],
    instruments: [],
    observations: [],
    worksRealized: [
      { id: 'wr1', text: 'Reemplazo completo de instalación eléctrica interior, conductores XLPE 2,5 mm² Cu', group: '' },
      { id: 'wr2', text: 'Tablero 12 circuitos con diferencial 2×63A 30 mA y termomagnéticas', group: 'Tableros' },
    ],
    worksPending: [],
    worksTodo: [],
    tests: [
      { id: 't1', type: 'continuidad', label: 'Continuidad', value: '0.12', unit: 'Ω', methodology: '', status: 'cumple' },
      { id: 't2', type: 'tierra', label: 'Puesta a tierra', value: '8.4', unit: 'Ω', methodology: '', status: 'cumple' },
    ],
    photos: [
      { id: 'p1', url: 'https://picsum.photos/seed/house1/800/600', caption: 'FACHADA PRINCIPAL / VIVIENDA', order: 0 },
      { id: 'p2', url: 'https://picsum.photos/seed/house2/800/600', caption: 'TABLERO GENERAL / INSTALACIÓN NUEVA', order: 1 },
    ],
    coverPhotoUrl: 'https://picsum.photos/seed/house1/400/250',
    lastSaved: '2024-02-28T16:00:00Z',
    exportHistory: [{ version: '1.0', format: 'pdf', date: '2024-02-28', filename: 'informe_almagro_v1.0.pdf' }],
    wizardStep: 8,
  },
  {
    id: '3',
    type: 'inicial',
    status: 'revision',
    projectName: 'Centro Respiración San Antonio',
    address: 'Costanera Norte 456',
    commune: 'San Antonio',
    city: 'San Antonio',
    region: 'Región de Valparaíso',
    utmX: '276.543',
    utmY: '6.221.890',
    client: 'Ministerio de Salud — CESFAM San Antonio',
    clientRut: '61.002.000-3',
    installationType: 'Centro de salud',
    date: '2024-03-20',
    norms: ['RIC N°1', 'RIC N°19', 'DS 8/2019', 'NCh 1552'],
    instruments: [],
    observations: [
      { id: 'o1', text: 'Iluminación de emergencia ausente en pasillos de evacuación, incumpliendo RIC N°19', group: '' },
      { id: 'o2', text: 'Tablero de distribución sin diagrama unilineal actualizado', group: '' },
      { id: 'o3', text: 'Tomacorrientes sin protección diferencial en sala de procedimientos', group: '' },
      { id: 'o4', text: 'Sistema UPS sin mantenimiento certificado, equipos críticos sin respaldo', group: '' },
    ],
    worksRealized: [],
    worksPending: [
      { id: 'wp1', text: 'Instalación de luminarias de emergencia LED en vías de evacuación (18 puntos)', group: '' },
      { id: 'wp2', text: 'Actualización de tablero general con protecciones diferidas para equipos médicos', group: 'Tableros' },
      { id: 'wp3', text: 'Sistema UPS 10 kVA para zona crítica UCI', group: '' },
    ],
    worksTodo: [],
    tests: [],
    photos: [
      { id: 'p1', url: 'https://picsum.photos/seed/health1/800/600', caption: 'FACHADA PRINCIPAL / CESFAM SAN ANTONIO', order: 0 },
      { id: 'p2', url: 'https://picsum.photos/seed/health2/800/600', caption: 'SALA DE URGENCIAS / TABLERO DE DISTRIBUCIÓN', order: 1 },
      { id: 'p3', url: 'https://picsum.photos/seed/health3/800/600', caption: 'PASILLO PRINCIPAL / AUSENCIA LUCES EMERGENCIA', order: 2 },
    ],
    coverPhotoUrl: 'https://picsum.photos/seed/health1/400/250',
    lastSaved: '2024-03-20T11:45:00Z',
    exportHistory: [],
    wizardStep: 6,
  },
  {
    id: '4',
    type: 'inicial',
    status: 'borrador',
    projectName: 'Nuevo Garaje AMECO',
    address: 'Av. Industrial 789',
    commune: 'Pudahuel',
    city: 'Santiago',
    region: 'Región Metropolitana',
    utmX: '335.210',
    utmY: '6.289.450',
    client: 'AMECO Chile S.A.',
    clientRut: '76.890.123-K',
    installationType: 'Industrial',
    date: '2024-03-22',
    norms: ['RIC N°1', 'RIC N°5', 'DS 8/2019'],
    instruments: [],
    observations: [],
    worksRealized: [],
    worksPending: [],
    worksTodo: [],
    tests: [],
    photos: [],
    lastSaved: '2024-03-22T09:20:00Z',
    exportHistory: [],
    wizardStep: 2,
  },
  {
    id: '5',
    type: 'imagenes',
    status: 'finalizado',
    projectName: 'Residencial Jonás — Informe Fotográfico',
    address: 'Los Arrayanes 234',
    commune: 'La Florida',
    city: 'Santiago',
    region: 'Región Metropolitana',
    utmX: '352.100',
    utmY: '6.282.300',
    client: 'Jonás Construcciones Ltda.',
    clientRut: '77.123.456-1',
    installationType: 'Edificio residencial',
    date: '2024-03-18',
    norms: [],
    instruments: [],
    observations: [],
    worksRealized: [],
    worksPending: [],
    worksTodo: [],
    tests: [],
    photos: [
      { id: 'p1', url: 'https://picsum.photos/seed/res1/800/600', caption: 'FACHADA PRINCIPAL / EDIFICIO RESIDENCIAL', order: 0 },
      { id: 'p2', url: 'https://picsum.photos/seed/res2/800/600', caption: 'TABLERO GENERAL / PISO 1', order: 1 },
      { id: 'p3', url: 'https://picsum.photos/seed/res3/800/600', caption: 'SALA DE MÁQUINAS / ASCENSOR', order: 2 },
      { id: 'p4', url: 'https://picsum.photos/seed/res4/800/600', caption: 'MEDIDOR KWH / CÁMARA DE MEDICIÓN', order: 3 },
      { id: 'p5', url: 'https://picsum.photos/seed/res5/800/600', caption: 'SISTEMA PUESTA A TIERRA / SUBTERRÁNEO', order: 4 },
      { id: 'p6', url: 'https://picsum.photos/seed/res6/800/600', caption: 'EMPALME SUBTERRÁNEO / CANALIZACIÓN', order: 5 },
    ],
    coverPhotoUrl: 'https://picsum.photos/seed/res1/400/250',
    lastSaved: '2024-03-18T17:00:00Z',
    exportHistory: [{ version: '1.0', format: 'pdf', date: '2024-03-18', filename: 'informe_imagenes_jonas_v1.0.pdf' }],
    wizardStep: 8,
  },
];

export default function App() {
  const [view, setView] = useState<View>('login');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [reports, setReports] = useState<Report[]>(MOCK_REPORTS);
  const [selectedTemplate, setSelectedTemplate] = useState<ReportType | null>(null);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [exportingReportId, setExportingReportId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  // Track draft ID for new (unsaved) reports being created
  const [draftId, setDraftId] = useState<string | null>(null);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = String(Date.now());
    setToasts(ts => [...ts, { id, message, type }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(ts => ts.filter(t => t.id !== id));
  }, []);

  const handleLogin = (u: UserProfile) => {
    setUser(u);
    setView('dashboard');
  };

  const handleSelectTemplate = (type: ReportType) => {
    setSelectedTemplate(type);
    setEditingReportId(null);
    setDraftId(null);
    setView('wizard');
  };

  const handleEditReport = (id: string) => {
    const r = reports.find(r => r.id === id);
    if (r) {
      setSelectedTemplate(r.type);
      setEditingReportId(id);
      setDraftId(null);
      setView('wizard');
    }
  };

  const handleSaveDraft = useCallback((data: WizardData, step: number) => {
    if (editingReportId) {
      setReports(rs => rs.map(r =>
        r.id === editingReportId
          ? { ...r, ...wizardDataToReport(data), wizardStep: step, lastSaved: new Date().toISOString() }
          : r
      ));
    } else {
      // Persist new report as a draft so it's not lost
      setReports(rs => {
        const existingDraft = draftId ? rs.find(r => r.id === draftId) : null;
        if (existingDraft) {
          return rs.map(r =>
            r.id === draftId
              ? { ...r, ...wizardDataToReport(data), wizardStep: step, lastSaved: new Date().toISOString() }
              : r
          );
        }
        const newId = `draft-${Date.now()}`;
        setDraftId(newId);
        const newDraft: Report = {
          ...wizardDataToReport(data),
          id: newId,
          type: selectedTemplate!,
          status: 'borrador',
          lastSaved: new Date().toISOString(),
          exportHistory: [],
          wizardStep: step,
          coverPhotoUrl: data.photos[0]?.url,
        };
        return [...rs, newDraft];
      });
    }
  }, [editingReportId, draftId, selectedTemplate]);

  const handleFinishWizard = (data: WizardData) => {
    const id = editingReportId || draftId || String(Date.now());
    const newReport: Report = {
      ...wizardDataToReport(data),
      id,
      type: selectedTemplate!,
      status: 'finalizado',
      lastSaved: new Date().toISOString(),
      exportHistory: editingReportId ? (reports.find(r => r.id === editingReportId)?.exportHistory ?? []) : [],
      wizardStep: 8,
      coverPhotoUrl: data.photos[0]?.url,
    };
    setReports(rs => {
      const exists = rs.find(r => r.id === id);
      if (exists) return rs.map(r => r.id === id ? newReport : r);
      return [...rs, newReport];
    });
    setDraftId(null);
    setExportingReportId(id);
    setView('dashboard');
    showToast('Informe finalizado correctamente', 'success');
  };

  const handleDeleteReport = (id: string) => {
    const r = reports.find(r => r.id === id);
    setReports(rs => rs.filter(r => r.id !== id));
    showToast(`"${r?.projectName || 'Informe'}" eliminado`, 'info');
  };

  const handleChangeStatus = (id: string, status: ReportStatus) => {
    setReports(rs => rs.map(r => r.id === id ? { ...r, status } : r));
    const labels: Record<ReportStatus, string> = {
      borrador: 'borrador', revision: 'en revisión', finalizado: 'finalizado', exportado: 'exportado',
    };
    showToast(`Estado actualizado: ${labels[status]}`, 'success');
  };

  const handleDuplicateReport = (id: string) => {
    const r = reports.find(r => r.id === id);
    if (!r) return;
    const copy: Report = {
      ...r,
      id: String(Date.now()),
      projectName: `${r.projectName} (copia)`,
      status: 'borrador',
      exportHistory: [],
      lastSaved: new Date().toISOString(),
    };
    setReports(rs => [copy, ...rs]);
    showToast('Informe duplicado como borrador', 'success');
  };

  const exportingReport = exportingReportId ? reports.find(r => r.id === exportingReportId) : null;

  const wizardInitialData =
    editingReportId ? reportToWizardData(reports.find(r => r.id === editingReportId)!) :
    draftId        ? reportToWizardData(reports.find(r => r.id === draftId)!)        :
    undefined;

  return (
    <div className="min-h-screen">
      {view === 'login' && <LoginView onLogin={handleLogin} />}

      {view === 'dashboard' && user && (
        <DashboardView
          user={user}
          reports={reports}
          onNewReport={() => setView('template')}
          onEditReport={handleEditReport}
          onExportReport={id => setExportingReportId(id)}
          onDeleteReport={handleDeleteReport}
          onChangeStatus={handleChangeStatus}
          onDuplicateReport={handleDuplicateReport}
          onProfile={() => setView('profile')}
          onLogout={() => { setUser(null); setView('login'); }}
        />
      )}

      {view === 'template' && (
        <TemplateSelectView
          onSelect={handleSelectTemplate}
          onBack={() => setView('dashboard')}
        />
      )}

      {view === 'wizard' && selectedTemplate && (
        <WizardView
          reportType={selectedTemplate}
          initialData={wizardInitialData}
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
        />
      )}

      {exportingReport && (
        <ExportModal
          report={exportingReport}
          onClose={() => setExportingReportId(null)}
          onExport={(format, options) => {
            setReports(rs => rs.map(r =>
              r.id === exportingReport.id
                ? {
                    ...r,
                    status: 'exportado',
                    exportHistory: [...r.exportHistory, {
                      version: `1.${r.exportHistory.length}`,
                      format,
                      date: new Date().toLocaleDateString('es-CL'),
                      filename: `${options.filename}.${format}`,
                    }],
                  }
                : r
            ));
            setExportingReportId(null);
            showToast(`Informe exportado como ${format.toUpperCase()}`, 'success');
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
    address: data.address,
    commune: data.commune,
    city: data.city,
    region: data.region,
    utmX: data.utmX,
    utmY: data.utmY,
    client: data.client,
    clientRut: data.clientRut,
    installationType: data.installationType,
    date: data.date,
    norms: data.norms,
    instruments: data.instruments,
    observations: data.observations,
    worksRealized: data.worksRealized,
    worksPending: data.worksPending,
    worksTodo: data.worksTodo,
    tests: data.tests,
    photos: data.photos,
  };
}

function reportToWizardData(report: Report): Partial<WizardData> {
  return {
    projectName: report.projectName,
    installationType: report.installationType,
    client: report.client,
    clientRut: report.clientRut || '',
    address: report.address,
    commune: report.commune,
    city: report.city,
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
  };
}
