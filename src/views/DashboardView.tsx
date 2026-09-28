import { useState, useRef, useEffect } from 'react';
import { Report, ReportStatus, ReportType, UserProfile } from '../types';
import { getInitials } from '../lib/auth';
import { StatusBadge, TypeBadge } from '../components/SharedComponents';

interface Props {
  user: UserProfile;
  reports: Report[];
  onNewReport: () => void;
  onEditReport: (id: string) => void;
  onExportReport: (id: string) => void;
  onQuoteReport: (id: string) => void;
  onDeleteReport: (id: string) => void;
  onDeleteReports: (ids: string[]) => void;
  onChangeStatus: (id: string, status: ReportStatus) => void;
  onDuplicateReport: (id: string) => void;
  onProfile: () => void;
  onLogout: () => void;
}

type SortKey = 'recent' | 'oldest' | 'az';

export default function DashboardView({
  user, reports,
  onNewReport, onEditReport, onExportReport, onQuoteReport,
  onDeleteReport, onDeleteReports, onChangeStatus, onDuplicateReport,
  onProfile, onLogout,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'todos'>('todos');
  const [typeFilter, setTypeFilter] = useState<ReportType | 'todos'>('todos');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [showProfile, setShowProfile] = useState(false);
  const [deleteConfirmIds, setDeleteConfirmIds] = useState<string[]>([]);
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  // Close profile dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfile(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = reports
    .filter(r => {
      if (statusFilter !== 'todos' && r.status !== statusFilter) return false;
      if (typeFilter !== 'todos' && r.type !== typeFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        return (
          r.projectName.toLowerCase().includes(q) ||
          r.address.toLowerCase().includes(q) ||
          r.client.toLowerCase().includes(q) ||
          r.commune.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sort === 'recent') return new Date(b.date).getTime() - new Date(a.date).getTime();
      if (sort === 'oldest') return new Date(a.date).getTime() - new Date(b.date).getTime();
      return a.projectName.localeCompare(b.projectName, 'es');
    });

  const counts = {
    total: reports.length,
    borrador: reports.filter(r => r.status === 'borrador').length,
    finalizado: reports.filter(r => r.status === 'finalizado').length,
    exportado: reports.filter(r => r.status === 'exportado').length,
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top navigation */}
      <header className="bg-primary text-white sticky top-0 z-30 shadow-lg">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          {/* Logo */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 bg-accent rounded-lg flex items-center justify-center">
              <svg className="w-4.5 h-4.5 text-primary-dark" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <div className="hidden sm:block">
              <p className="font-bold text-sm leading-none">InfoElec</p>
              <p className="text-primary-surface/50 text-xs">Sistema SEC/RIC</p>
            </div>
          </div>

          {/* Search – desktop */}
          <div className="flex-1 max-w-xs hidden md:block">
            <div className="relative">
              <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-primary-surface/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar proyecto, cliente..."
                className="w-full pl-8 pr-3 py-2 bg-primary-light/50 text-white placeholder:text-primary-surface/40 rounded-lg text-sm outline-none focus:bg-primary-light border border-primary-light/30 focus:border-accent/40 transition-all"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onNewReport}
              className="flex items-center gap-1.5 bg-accent hover:bg-accent-dark text-primary-dark font-semibold px-3 py-2 rounded-lg text-sm transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              <span className="hidden sm:inline">Nuevo informe</span>
            </button>
            {/* Avatar / profile dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setShowProfile(!showProfile)}
                className="w-9 h-9 rounded-full bg-primary-light flex items-center justify-center text-white font-semibold text-sm hover:bg-accent hover:text-primary-dark transition-colors"
              >
                {getInitials(user.name, user.email)}
              </button>
              {showProfile && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <p className="font-semibold text-slate-900 text-sm">{user.name || user.email}</p>
                    <p className="text-xs text-slate-500">{user.email}</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-xs bg-primary-surface text-primary px-2 py-0.5 rounded font-semibold border border-primary/20">
                        Clase {user.licenseClass}
                      </span>
                      <span className="text-xs text-slate-400">{user.rut}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => { setShowProfile(false); onProfile(); }}
                    className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                  >
                    <svg className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                    </svg>
                    Mi perfil
                  </button>
                  <button
                    onClick={onLogout}
                    className="w-full text-left px-4 py-2.5 text-sm text-danger hover:bg-danger-surface flex items-center gap-2 transition-colors"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
                    </svg>
                    Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 py-6">
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Total informes', value: counts.total, icon: '📄', accent: '' },
            { label: 'Borradores',     value: counts.borrador,  icon: '✏️', accent: 'text-warning' },
            { label: 'Finalizados',    value: counts.finalizado, icon: '✅', accent: 'text-success' },
            { label: 'Exportados',     value: counts.exportado,  icon: '📤', accent: 'text-slate-500' },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-1">
                <span className="text-lg">{s.icon}</span>
                <span className={`text-2xl font-bold ${s.accent || 'text-primary'}`}>{s.value}</span>
              </div>
              <p className="text-xs text-slate-500 font-medium">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Mobile search */}
        <div className="md:hidden mb-4">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar proyecto, cliente..."
              className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10 transition-all"
            />
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="flex gap-1.5 flex-wrap">
            {(['todos', 'borrador', 'revision', 'finalizado', 'exportado'] as const).map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  statusFilter === s
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-primary/30 hover:text-primary'
                }`}
              >
                {s === 'todos' ? 'Todos' : s === 'revision' ? 'En revisión' : s.charAt(0).toUpperCase() + s.slice(1)}
                {s !== 'todos' && (
                  <span className={`ml-1.5 text-xs ${statusFilter === s ? 'text-white/70' : 'text-slate-400'}`}>
                    {reports.filter(r => r.status === s).length}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="w-px h-5 bg-slate-200 hidden sm:block" />

          <div className="flex gap-1.5 flex-wrap">
            {(['todos', 'verificacion', 'inicial', 'imagenes'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  typeFilter === t
                    ? 'bg-primary-surface text-primary border border-primary/20'
                    : 'bg-white text-slate-500 border border-slate-200 hover:text-primary'
                }`}
              >
                {t === 'todos' ? 'Todos los tipos' : t === 'verificacion' ? 'Verificación' : t === 'inicial' ? 'Inicial' : 'Imágenes'}
              </button>
            ))}
          </div>
        </div>

        {/* Results header */}
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm text-slate-500">
            {filtered.length} informe{filtered.length !== 1 ? 's' : ''}
            {search && <span className="ml-1 text-primary">· "{search}"</span>}
          </p>
          <div className="flex items-center gap-2">
            <select
              value={sort}
              onChange={e => setSort(e.target.value as SortKey)}
              className="text-xs text-slate-500 bg-white border border-slate-200 rounded-lg px-2 py-1.5 outline-none focus:border-primary/30 cursor-pointer"
            >
              <option value="recent">Más reciente</option>
              <option value="oldest">Más antiguo</option>
              <option value="az">Nombre A–Z</option>
            </select>
            <button
              onClick={() => {
                setSelectionMode(mode => !mode);
                setSelectedReportIds([]);
              }}
              title={selectionMode ? 'Cancelar selección' : 'Eliminar informes'}
              aria-label={selectionMode ? 'Cancelar selección' : 'Eliminar informes'}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${selectionMode ? 'border-danger bg-danger text-white' : 'border-danger/30 bg-white text-danger hover:bg-danger-surface'}`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1 1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </button>
          </div>
        </div>

        {selectedReportIds.length > 0 && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-danger/20 bg-danger-surface px-4 py-3">
            <p className="text-sm font-medium text-danger">
              {selectedReportIds.length} informe{selectedReportIds.length === 1 ? '' : 's'} seleccionado{selectedReportIds.length === 1 ? '' : 's'}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSelectedReportIds([])}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"
              >
                Cancelar
              </button>
              <button
                onClick={() => setDeleteConfirmIds(selectedReportIds)}
                className="flex items-center gap-1.5 rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:bg-danger/90"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1 1h4a1 1 0 0 1 1 1v2"/>
                </svg>
                Eliminar seleccionados
              </button>
            </div>
          </div>
        )}

        {/* Empty state */}
        {filtered.length === 0 && (
          <div className="text-center py-16">
            <div className="w-16 h-16 bg-slate-200 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
            </div>
            <p className="text-slate-700 font-semibold mb-1">No hay informes</p>
            <p className="text-slate-400 text-sm mb-5">
              {search ? 'Prueba con otro término de búsqueda.' : 'Crea tu primer informe técnico.'}
            </p>
            {!search && (
              <button
                onClick={onNewReport}
                className="inline-flex items-center gap-2 bg-primary text-white px-5 py-2.5 rounded-xl font-semibold text-sm hover:bg-primary-light transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Nuevo informe
              </button>
            )}
          </div>
        )}

        {/* Report grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(report => (
            <ReportCard
              key={report.id}
              report={report}
              onEdit={() => onEditReport(report.id)}
              onExport={() => onExportReport(report.id)}
              onQuote={() => onQuoteReport(report.id)}
              onChangeStatus={(status) => onChangeStatus(report.id, status)}
              onDuplicate={() => onDuplicateReport(report.id)}
              onDelete={() => setDeleteConfirmIds([report.id])}
              selectionMode={selectionMode}
              selected={selectedReportIds.includes(report.id)}
              onSelect={() => setSelectedReportIds(ids => ids.includes(report.id) ? ids.filter(id => id !== report.id) : [...ids, report.id])}
            />
          ))}
        </div>
      </main>

      {/* FAB mobile */}
      <button
        onClick={onNewReport}
        className="fixed bottom-6 right-6 w-14 h-14 bg-accent hover:bg-accent-dark text-primary-dark rounded-full shadow-xl flex items-center justify-center md:hidden z-20 transition-all active:scale-95"
      >
        <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      </button>

      {/* Delete confirmation modal */}
      {deleteConfirmIds.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setDeleteConfirmId(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <div className="w-12 h-12 bg-danger-surface rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-danger" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-900 text-center mb-1">¿Eliminar {deleteConfirmIds.length === 1 ? 'informe' : 'informes'}?</h3>
            <p className="text-sm text-slate-500 text-center mb-5">
              {deleteConfirmIds.length === 1
                ? reports.find(r => r.id === deleteConfirmIds[0])?.projectName
                : `Se eliminarán ${deleteConfirmIds.length} informes seleccionados.`}<br />
              Esta acción no se puede deshacer.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteConfirmIds([])}
                className="flex-1 py-2.5 border border-slate-200 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (deleteConfirmIds.length === 1) onDeleteReport(deleteConfirmIds[0]);
                  else onDeleteReports(deleteConfirmIds);
                  setSelectedReportIds(ids => ids.filter(id => !deleteConfirmIds.includes(id)));
                  setDeleteConfirmIds([]);
                }}
                className="flex-1 py-2.5 bg-danger text-white rounded-xl text-sm font-semibold hover:bg-danger/90 transition-colors"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Report Card ─────────────────────────────────────────────────────────────

interface CardProps {
  report: Report;
  onEdit: () => void;
  onExport: () => void;
  onQuote: () => void;
  onChangeStatus: (s: ReportStatus) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  selected: boolean;
  onSelect: () => void;
  selectionMode: boolean;
}

const borderAccent: Record<ReportStatus, string> = {
  borrador:   'border-l-warning',
  revision:   'border-l-primary',
  finalizado: 'border-l-success',
  exportado:  'border-l-slate-400',
};

const NEXT_STATUS: Partial<Record<ReportStatus, { status: ReportStatus; label: string }>> = {
  borrador:   { status: 'revision',   label: 'Marcar en revisión' },
  revision:   { status: 'finalizado', label: 'Marcar finalizado' },
  finalizado: { status: 'revision',   label: 'Volver a revisión' },
};

function ReportCard({ report, onEdit, onExport, onQuote, onChangeStatus, onDuplicate, onDelete, selected, onSelect, selectionMode }: CardProps) {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const nextStatus = NEXT_STATUS[report.status];

  return (
    <div className={`relative bg-white rounded-xl border border-slate-200 border-l-4 ${borderAccent[report.status]} shadow-sm hover:shadow-md transition-all overflow-visible`}>
      {/* Cover photo */}
      {report.coverPhotoUrl && (
        <div className="h-36 rounded-t-xl bg-slate-200 overflow-hidden">
          <img src={report.coverPhotoUrl} alt="" className="w-full h-full object-cover" />
        </div>
      )}

      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-start gap-2">
            {selectionMode && (
              <button
                onClick={onSelect}
                aria-label={`${selected ? 'Deseleccionar' : 'Seleccionar'} informe ${report.projectName}`}
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${selected ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white hover:border-primary/50'}`}
              >
                {selected && <span className="text-xs leading-none">✓</span>}
              </button>
            )}
            <div className="flex flex-col gap-1.5">
              <StatusBadge status={report.status} />
              <TypeBadge type={report.type} />
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {report.exportHistory.length > 0 && (
              <span className="text-xs font-mono text-slate-400 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                v{report.exportHistory[report.exportHistory.length - 1].version}
              </span>
            )}
            {/* 3-dot menu */}
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setShowMenu(!showMenu)}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
                </svg>
              </button>
              {showMenu && (
                <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 overflow-hidden">
                  <button
                    onClick={() => { onEdit(); setShowMenu(false); }}
                    className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <svg className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                    Editar
                  </button>
                  {nextStatus && (
                    <button
                      onClick={() => { onChangeStatus(nextStatus.status); setShowMenu(false); }}
                      className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <svg className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                      </svg>
                      {nextStatus.label}
                    </button>
                  )}
                  {report.status !== 'borrador' && (
                    <button
                      onClick={() => { onExport(); setShowMenu(false); }}
                      className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <svg className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      Exportar
                    </button>
                  )}
                  <button
                    onClick={() => { onQuote(); setShowMenu(false); }}
                    className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <svg className="w-4 h-4 text-accent-dark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h5M8 16h8"/></svg>
                    Cotizar proyecto
                  </button>
                  <button
                    onClick={() => { onDuplicate(); setShowMenu(false); }}
                    className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <svg className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                    </svg>
                    Duplicar
                  </button>
                  <div className="border-t border-slate-100 mt-1 pt-1">
                    <button
                      onClick={() => { onDelete(); setShowMenu(false); }}
                      className="w-full text-left px-3.5 py-2 text-sm text-danger hover:bg-danger-surface flex items-center gap-2"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                      </svg>
                      Eliminar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <h3 className="font-bold text-slate-900 text-sm leading-snug mb-1 line-clamp-2">
          {report.projectName}
        </h3>
        <p className="text-xs text-slate-500 flex items-start gap-1 mb-0.5">
          <svg className="w-3 h-3 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
          </svg>
          {report.address}, {report.commune}
        </p>
        <p className="text-xs text-slate-400 mb-3 truncate">
          {report.client}
        </p>

        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
          <p className="text-xs text-slate-400">
            {new Date(report.date).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })}
          </p>
          <div className="flex gap-1.5">
            <button
              onClick={onEdit}
              className="px-2.5 py-1.5 text-xs font-semibold text-primary bg-primary-surface hover:bg-primary hover:text-white rounded-lg transition-colors"
            >
              {report.status === 'borrador' ? 'Continuar' : 'Editar'}
            </button>
            {report.status !== 'borrador' && (
              <button
                onClick={onExport}
                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-primary hover:bg-primary-light rounded-lg transition-colors flex items-center gap-1"
              >
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                Exportar
              </button>
            )}
            <button
              onClick={onQuote}
              className="px-2.5 py-1.5 text-xs font-semibold text-accent-dark bg-accent/10 hover:bg-accent/20 rounded-lg transition-colors"
            >
              Cotizar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}