import { useState, useRef, useEffect, useMemo } from 'react';
import { Instrument, Quote, Report, ReportStatus, ReportType, UserProfile } from '../types';
import { getInitials } from '../lib/auth';
import { StatusBadge, TypeBadge } from '../components/SharedComponents';
import { clp } from '../lib/quotes';

interface Props {
  user: UserProfile;
  reports: Report[];
  quotes: Quote[];
  instruments: Instrument[];
  loading: boolean;
  quotesLocal: boolean;
  onNewReport: () => void;
  onEditReport: (id: string) => void;
  onExportReport: (id: string) => void;
  onQuoteReport: (reportId: string, quoteId?: string) => void;
  onDeleteReports: (ids: string[]) => void;
  onChangeStatus: (id: string, status: ReportStatus) => void;
  onDuplicateReport: (id: string) => void;
  onProfile: () => void;
  onLogout: () => void;
}

type SortKey = 'recent' | 'oldest' | 'az' | 'inspection';
type Tab = 'informes' | 'cotizaciones';

const DAY = 24 * 3600 * 1000;
const QUOTE_STATUS_LABEL: Record<Quote['status'], { label: string; classes: string }> = {
  borrador: { label: 'Borrador', classes: 'bg-warning-surface text-warning' },
  enviada: { label: 'Enviada', classes: 'bg-primary-surface text-primary' },
  aceptada: { label: 'Aceptada', classes: 'bg-success-surface text-success' },
  rechazada: { label: 'Rechazada', classes: 'bg-danger-surface text-danger' },
};

function normalize(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export default function DashboardView({
  user, reports, quotes, instruments, loading, quotesLocal,
  onNewReport, onEditReport, onExportReport, onQuoteReport,
  onDeleteReports, onChangeStatus, onDuplicateReport, onProfile, onLogout,
}: Props) {
  const [tab, setTab] = useState<Tab>('informes');
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'todos'>('todos');
  const [typeFilter, setTypeFilter] = useState<ReportType | 'todos'>('todos');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [showProfile, setShowProfile] = useState(false);
  const [deleteConfirmIds, setDeleteConfirmIds] = useState<string[]>([]);
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (profileRef.current && !profileRef.current.contains(e.target as Node)) setShowProfile(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setShowProfile(false); setDeleteConfirmIds([]); } };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('keydown', esc); };
  }, []);

  const quoteByReport = useMemo(() => {
    const map = new Map<string, Quote>();
    quotes.forEach(q => { if (!map.has(q.reportId)) map.set(q.reportId, q); });
    return map;
  }, [quotes]);

  const filtered = useMemo(() => {
    const q = normalize(search.trim());
    return reports
      .filter(r => {
        if (statusFilter !== 'todos' && r.status !== statusFilter) return false;
        if (typeFilter !== 'todos' && r.type !== typeFilter) return false;
        if (!q) return true;
        return normalize([r.projectName, r.address, r.client, r.commune, r.clientRut].join(' ')).includes(q);
      })
      .sort((a, b) => {
        if (sort === 'recent') return new Date(b.lastSaved).getTime() - new Date(a.lastSaved).getTime();
        if (sort === 'oldest') return new Date(a.lastSaved).getTime() - new Date(b.lastSaved).getTime();
        if (sort === 'inspection') return (b.date || '').localeCompare(a.date || '');
        return a.projectName.localeCompare(b.projectName, 'es');
      });
  }, [reports, statusFilter, typeFilter, search, sort]);

  // ── Indicadores ──
  const now = Date.now();
  const counts = {
    total: reports.length,
    borrador: reports.filter(r => r.status === 'borrador').length,
    entregados: reports.filter(r => r.status === 'finalizado' || r.status === 'exportado').length,
  };
  const quotedTotal = quotes.reduce((s, q) => s + q.total, 0);
  const acceptedTotal = quotes.filter(q => q.status === 'aceptada').reduce((s, q) => s + q.total, 0);
  const decided = quotes.filter(q => q.status === 'aceptada' || q.status === 'rechazada').length;
  const winRate = decided ? quotes.filter(q => q.status === 'aceptada').length / decided : null;

  const staleDrafts = reports.filter(r => r.status === 'borrador' && now - new Date(r.lastSaved).getTime() > 7 * DAY);
  const expiredInstruments = instruments.filter(i => i.selected && i.calibrationDate && now - new Date(i.calibrationDate).getTime() > 365 * DAY);
  const soonInstruments = instruments.filter(i => i.selected && i.calibrationDate && (() => { const age = now - new Date(i.calibrationDate).getTime(); return age <= 365 * DAY && age > 300 * DAY; })());
  const alerts = [
    ...(expiredInstruments.length ? [{ tone: 'danger', text: `Calibración vencida: ${expiredInstruments.map(i => i.name).join(', ')}.`, action: { label: 'Actualizar', onClick: onProfile } }] : []),
    ...(soonInstruments.length ? [{ tone: 'warning', text: `Calibración por vencer: ${soonInstruments.map(i => i.name).join(', ')}.`, action: { label: 'Revisar', onClick: onProfile } }] : []),
    ...(staleDrafts.length ? [{ tone: 'warning', text: `${staleDrafts.length} borrador(es) sin cambios hace más de 7 días.`, action: { label: 'Ver', onClick: () => { setTab('informes'); setStatusFilter('borrador'); } } }] : []),
    ...(quotesLocal ? [{ tone: 'info', text: 'Las cotizaciones se están guardando solo en este dispositivo. Aplica la migración de base de datos para sincronizarlas.', action: undefined }] : []),
  ] as { tone: 'danger' | 'warning' | 'info'; text: string; action?: { label: string; onClick: () => void } }[];

  // Actividad de los últimos 6 meses (informes creados/actualizados por mes de inspección).
  const months = useMemo(() => {
    const out: { key: string; label: string; reports: number; quoted: number }[] = [];
    const base = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      out.push({ key, label: d.toLocaleDateString('es-CL', { month: 'short' }).replace('.', ''), reports: 0, quoted: 0 });
    }
    reports.forEach(r => { const m = out.find(x => x.key === (r.date || r.lastSaved).slice(0, 7)); if (m) m.reports += 1; });
    quotes.forEach(q => { const m = out.find(x => x.key === (q.data.date || q.updatedAt).slice(0, 7)); if (m) m.quoted += q.total; });
    return out;
  }, [reports, quotes]);

  const toggleSelected = (id: string) => setSelectedReportIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <header className="bg-primary text-white sticky top-0 z-30 shadow-lg">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 bg-accent rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4 text-primary-dark" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
            </div>
            <div className="hidden sm:block">
              <p className="font-bold text-sm leading-none">InfoElec</p>
              <p className="text-primary-surface/50 text-xs">{user.company || 'CM Ingenierías Corporativas'}</p>
            </div>
          </div>

          <div className="flex-1 max-w-sm hidden md:block">
            <SearchInput value={search} onChange={setSearch} dark />
          </div>

          <div className="flex items-center gap-2">
            <button onClick={onNewReport} className="flex items-center gap-1.5 bg-accent hover:bg-accent-dark text-primary-dark font-semibold px-3 py-2 rounded-lg text-sm transition-colors">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              <span className="hidden sm:inline">Nuevo proyecto</span>
            </button>
            <div className="relative" ref={profileRef}>
              <button onClick={() => setShowProfile(!showProfile)} aria-haspopup="menu" aria-expanded={showProfile} aria-label="Menú de usuario" className="w-9 h-9 rounded-full bg-primary-light flex items-center justify-center text-white font-semibold text-sm hover:bg-accent hover:text-primary-dark transition-colors">
                {getInitials(user.name, user.email)}
              </button>
              {showProfile && (
                <div role="menu" className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <p className="font-semibold text-slate-900 text-sm">{user.name || user.email}</p>
                    <p className="text-xs text-slate-500">{user.email}</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-xs bg-primary-surface text-primary px-2 py-0.5 rounded font-semibold border border-primary/20">Clase {user.licenseClass}</span>
                      <span className="text-xs text-slate-400">{user.rut}</span>
                    </div>
                  </div>
                  <button role="menuitem" onClick={() => { setShowProfile(false); onProfile(); }} className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50">Mi perfil y empresa</button>
                  <button role="menuitem" onClick={onLogout} className="w-full text-left px-4 py-2.5 text-sm text-danger hover:bg-danger-surface">Cerrar sesión</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 py-6">
        <div className="mb-5">
          <h1 className="text-xl font-bold text-slate-900">Hola{user.name ? `, ${user.name.split(' ')[0]}` : ''} 👋</h1>
          <p className="text-sm text-slate-500">Resumen de tus proyectos, informes y cotizaciones.</p>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Kpi label="Proyectos" value={String(counts.total)} hint={`${counts.borrador} en borrador`} />
          <Kpi label="Informes entregados" value={String(counts.entregados)} hint="Finalizados o exportados" tone="success" />
          <Kpi label="Monto cotizado" value={clp(quotedTotal)} hint={`${quotes.length} cotización(es)`} tone="accent" />
          <Kpi label="Cotizaciones aceptadas" value={clp(acceptedTotal)} hint={winRate === null ? 'Sin decisiones aún' : `Tasa de aprobación ${(winRate * 100).toFixed(0)} %`} tone="success" />
        </div>

        <div className="grid gap-3 lg:grid-cols-3 mb-6">
          <ActivityChart months={months} />
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm font-bold text-slate-800 mb-2">Alertas</p>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-400">Todo en orden: sin calibraciones vencidas ni borradores olvidados.</p>
            ) : (
              <ul className="space-y-2">
                {alerts.map(a => (
                  <li key={a.text} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${a.tone === 'danger' ? 'bg-danger-surface text-danger' : a.tone === 'warning' ? 'bg-warning-surface text-warning' : 'bg-primary-surface text-primary'}`}>
                    <span aria-hidden="true">{a.tone === 'danger' ? '⛔' : a.tone === 'warning' ? '⚠️' : 'ℹ️'}</span>
                    <span className="flex-1 font-medium">{a.text}</span>
                    {a.action && <button onClick={a.action.onClick} className="shrink-0 font-bold underline">{a.action.label}</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="md:hidden mb-4"><SearchInput value={search} onChange={setSearch} /></div>

        {/* Tabs */}
        <div className="mb-4 flex gap-1 border-b border-slate-200" role="tablist">
          {([['informes', `Proyectos e informes (${reports.length})`], ['cotizaciones', `Cotizaciones (${quotes.length})`]] as [Tab, string][]).map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === key ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{label}</button>
          ))}
        </div>

        {tab === 'cotizaciones' ? (
          <QuotesTable quotes={quotes} reports={reports} search={search} onOpen={(reportId, quoteId) => onQuoteReport(reportId, quoteId)} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className="flex gap-1.5 flex-wrap">
                {(['todos', 'borrador', 'revision', 'finalizado', 'exportado'] as const).map(s => (
                  <button key={s} onClick={() => setStatusFilter(s)} aria-pressed={statusFilter === s} className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${statusFilter === s ? 'bg-primary text-white shadow-sm' : 'bg-white text-slate-600 border border-slate-200 hover:border-primary/30 hover:text-primary'}`}>
                    {s === 'todos' ? 'Todos' : s === 'revision' ? 'En revisión' : s.charAt(0).toUpperCase() + s.slice(1)}
                    {s !== 'todos' && <span className={`ml-1.5 text-xs ${statusFilter === s ? 'text-white/70' : 'text-slate-400'}`}>{reports.filter(r => r.status === s).length}</span>}
                  </button>
                ))}
              </div>
              <div className="w-px h-5 bg-slate-200 hidden sm:block" />
              <select value={typeFilter} onChange={e => setTypeFilter(e.target.value as ReportType | 'todos')} aria-label="Filtrar por tipo" className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1.5 outline-none">
                <option value="todos">Todos los tipos</option>
                <option value="verificacion">Verificación</option>
                <option value="inicial">Inicial</option>
                <option value="imagenes">Imágenes</option>
              </select>
            </div>

            <div className="flex items-center justify-between mb-3">
              <p className="text-sm text-slate-500">
                {filtered.length} proyecto{filtered.length !== 1 ? 's' : ''}
                {search && <span className="ml-1 text-primary">· "{search}"</span>}
              </p>
              <div className="flex items-center gap-2">
                <select value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Ordenar" className="text-xs text-slate-500 bg-white border border-slate-200 rounded-lg px-2 py-1.5 outline-none cursor-pointer">
                  <option value="recent">Últimos modificados</option>
                  <option value="oldest">Más antiguos</option>
                  <option value="inspection">Fecha de inspección</option>
                  <option value="az">Nombre A–Z</option>
                </select>
                <button
                  onClick={() => { setSelectionMode(m => !m); setSelectedReportIds([]); }}
                  title={selectionMode ? 'Cancelar selección' : 'Seleccionar para eliminar'}
                  aria-label={selectionMode ? 'Cancelar selección' : 'Seleccionar para eliminar'}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${selectionMode ? 'border-danger bg-danger text-white' : 'border-danger/30 bg-white text-danger hover:bg-danger-surface'}`}
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                </button>
              </div>
            </div>

            {selectionMode && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/20 bg-danger-surface px-4 py-3">
                <p className="text-sm font-medium text-danger">{selectedReportIds.length} seleccionado(s)</p>
                <div className="flex items-center gap-2">
                  <button onClick={() => setSelectedReportIds(filtered.map(r => r.id))} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white">Seleccionar todos</button>
                  <button disabled={!selectedReportIds.length} onClick={() => setDeleteConfirmIds(selectedReportIds)} className="rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:bg-danger/90 disabled:opacity-50">Eliminar seleccionados</button>
                </div>
              </div>
            )}

            {loading && !reports.length ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
                {[0, 1, 2].map(i => <div key={i} className="h-44 animate-pulse rounded-xl bg-white border border-slate-200" />)}
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16">
                <p className="text-slate-700 font-semibold mb-1">{search || statusFilter !== 'todos' || typeFilter !== 'todos' ? 'Sin resultados' : 'Aún no tienes proyectos'}</p>
                <p className="text-slate-400 text-sm mb-5">{search ? 'Prueba con otro término de búsqueda.' : 'Crea tu primer informe técnico o cotización.'}</p>
                {!search && <button onClick={onNewReport} className="inline-flex items-center gap-2 bg-primary text-white px-5 py-2.5 rounded-xl font-semibold text-sm hover:bg-primary-light">+ Nuevo proyecto</button>}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filtered.map(report => (
                  <ReportCard
                    key={report.id}
                    report={report}
                    quote={quoteByReport.get(report.id)}
                    onEdit={() => onEditReport(report.id)}
                    onExport={() => onExportReport(report.id)}
                    onQuote={() => onQuoteReport(report.id, quoteByReport.get(report.id)?.id)}
                    onChangeStatus={status => onChangeStatus(report.id, status)}
                    onDuplicate={() => onDuplicateReport(report.id)}
                    onDelete={() => setDeleteConfirmIds([report.id])}
                    selectionMode={selectionMode}
                    selected={selectedReportIds.includes(report.id)}
                    onSelect={() => toggleSelected(report.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <button onClick={onNewReport} aria-label="Nuevo proyecto" className="fixed bottom-6 right-6 w-14 h-14 bg-accent hover:bg-accent-dark text-primary-dark rounded-full shadow-xl flex items-center justify-center md:hidden z-20 transition-all active:scale-95">
        <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>

      {deleteConfirmIds.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="delete-title">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setDeleteConfirmIds([])} />
          <div className="relative bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <h3 id="delete-title" className="text-base font-bold text-slate-900 text-center mb-1">¿Eliminar {deleteConfirmIds.length === 1 ? 'proyecto' : `${deleteConfirmIds.length} proyectos`}?</h3>
            <p className="text-sm text-slate-500 text-center mb-5">
              {deleteConfirmIds.length === 1 ? reports.find(r => r.id === deleteConfirmIds[0])?.projectName : 'Se eliminarán los proyectos seleccionados.'}
              <br />Se borrarán también sus cotizaciones. Esta acción no se puede deshacer.
            </p>
            <div className="flex gap-2">
              <button autoFocus onClick={() => setDeleteConfirmIds([])} className="flex-1 py-2.5 border border-slate-200 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancelar</button>
              <button
                onClick={() => {
                  onDeleteReports(deleteConfirmIds);
                  setSelectedReportIds(ids => ids.filter(id => !deleteConfirmIds.includes(id)));
                  setDeleteConfirmIds([]);
                  setSelectionMode(false);
                }}
                className="flex-1 py-2.5 bg-danger text-white rounded-xl text-sm font-semibold hover:bg-danger/90"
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

function SearchInput({ value, onChange, dark = false }: { value: string; onChange: (v: string) => void; dark?: boolean }) {
  return (
    <div className="relative">
      <svg className={`absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 ${dark ? 'text-primary-surface/40' : 'text-slate-400'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="Buscar proyecto, cliente, RUT, comuna..."
        aria-label="Buscar"
        className={dark
          ? 'w-full pl-8 pr-3 py-2 bg-primary-light/50 text-white placeholder:text-primary-surface/40 rounded-lg text-sm outline-none focus:bg-primary-light border border-primary-light/30 focus:border-accent/40'
          : 'w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10'}
      />
    </div>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: 'success' | 'accent' }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-xl sm:text-2xl font-black tracking-tight ${tone === 'success' ? 'text-success' : tone === 'accent' ? 'text-accent-dark' : 'text-primary'}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>
    </div>
  );
}

/** Barras de informes por mes (serie única, sin leyenda) con el monto cotizado como etiqueta. */
function ActivityChart({ months }: { months: { key: string; label: string; reports: number; quoted: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...months.map(m => m.reports));
  const W = 520;
  const H = 150;
  const pad = { l: 8, r: 8, t: 18, b: 22 };
  const slot = (W - pad.l - pad.r) / months.length;
  const barW = Math.min(44, slot * 0.55);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);

  return (
    <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-bold text-slate-800">Informes por mes</p>
        <p className="text-[11px] text-slate-400">Últimos 6 meses · fecha de inspección</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full h-auto" role="img" aria-label={`Informes por mes: ${months.map(m => `${m.label} ${m.reports}`).join(', ')}`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="#CBD5E1" strokeWidth="1" />
        {months.map((m, i) => {
          const cx = pad.l + slot * i + slot / 2;
          const top = y(m.reports);
          const h = Math.max(0, H - pad.b - top);
          return (
            <g key={m.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={cx - slot / 2} y={pad.t - 10} width={slot} height={H - pad.t} fill="transparent" />
              {h > 0 && <path d={`M${cx - barW / 2},${H - pad.b} V${top + 4} q0,-4 4,-4 H${cx + barW / 2 - 4} q4,0 4,4 V${H - pad.b} Z`} fill={hover === i ? '#1A4A7A' : '#2A78D6'} />}
              {(m.reports > 0 || hover === i) && <text x={cx} y={top - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F172A">{m.reports}</text>}
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="11" fill="#64748B">{m.label}</text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 h-4 text-[11px] text-slate-500">
        {hover !== null ? `${months[hover].label}: ${months[hover].reports} informe(s) · cotizado ${clp(months[hover].quoted)}` : 'Pasa el cursor por un mes para ver el monto cotizado.'}
      </p>
    </div>
  );
}

function QuotesTable({ quotes, reports, search, onOpen }: { quotes: Quote[]; reports: Report[]; search: string; onOpen: (reportId: string, quoteId: string) => void }) {
  const q = normalize(search.trim());
  const rows = quotes.filter(x => !q || normalize([x.data.number, x.data.title, x.data.client.name].join(' ')).includes(q));
  if (!rows.length) return <p className="py-12 text-center text-sm text-slate-400">{quotes.length ? 'Sin resultados.' : 'Aún no hay cotizaciones. Abre un proyecto y usa "Cotizar".'}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr><th className="px-4 py-2.5">N°</th><th className="px-4 py-2.5">Título / proyecto</th><th className="px-4 py-2.5">Cliente</th><th className="px-4 py-2.5">Estado</th><th className="px-4 py-2.5 text-right">Total c/IVA</th><th className="px-4 py-2.5" /></tr>
        </thead>
        <tbody>
          {rows.map(x => {
            const report = reports.find(r => r.id === x.reportId);
            const st = QUOTE_STATUS_LABEL[x.status];
            return (
              <tr key={x.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3 font-mono font-bold text-primary">{x.data.number}</td>
                <td className="px-4 py-3"><p className="font-semibold text-slate-800">{x.data.title}</p><p className="text-xs text-slate-400">{report?.projectName ?? 'Proyecto eliminado'}</p></td>
                <td className="px-4 py-3 text-slate-600">{x.data.client.name || '—'}</td>
                <td className="px-4 py-3"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${st.classes}`}>{st.label}</span></td>
                <td className="px-4 py-3 text-right font-mono font-semibold">{clp(x.total)}</td>
                <td className="px-4 py-3 text-right">{report && <button onClick={() => onOpen(x.reportId, x.id)} className="text-xs font-bold text-primary hover:underline">Abrir</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Report Card ─────────────────────────────────────────────────────────────

interface CardProps {
  report: Report;
  quote?: Quote;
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
  borrador: 'border-l-warning',
  revision: 'border-l-primary',
  finalizado: 'border-l-success',
  exportado: 'border-l-slate-400',
};

const NEXT_STATUS: Partial<Record<ReportStatus, { status: ReportStatus; label: string }>> = {
  borrador: { status: 'revision', label: 'Marcar en revisión' },
  revision: { status: 'finalizado', label: 'Marcar finalizado' },
  finalizado: { status: 'revision', label: 'Volver a revisión' },
  exportado: { status: 'revision', label: 'Volver a revisión' },
};

function ReportCard({ report, quote, onEdit, onExport, onQuote, onChangeStatus, onDuplicate, onDelete, selected, onSelect, selectionMode }: CardProps) {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMenu) return;
    const handler = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMenu]);

  const nextStatus = NEXT_STATUS[report.status];
  const high = report.observations.filter(o => o.severity === 'Alta').length;
  const failed = report.tests.filter(t => t.status === 'no_cumple').length;
  const inspection = report.date ? new Date(`${report.date}T12:00:00`).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Sin fecha';

  return (
    <div className={`relative bg-white rounded-xl border border-slate-200 border-l-4 ${borderAccent[report.status]} shadow-sm hover:shadow-md transition-all ${selected ? 'ring-2 ring-danger/40' : ''}`}>
      {report.coverPhotoUrl && (
        <button type="button" onClick={selectionMode ? onSelect : onEdit} className="block h-32 w-full rounded-tr-xl bg-slate-200 overflow-hidden" aria-label={`Abrir ${report.projectName}`}>
          <img src={report.coverPhotoUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
        </button>
      )}

      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-start gap-2">
            {selectionMode && (
              <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Seleccionar ${report.projectName}`} className="mt-1 h-4 w-4 accent-[#DC2626]" />
            )}
            <div className="flex flex-wrap gap-1.5">
              <StatusBadge status={report.status} />
              <TypeBadge type={report.type} />
            </div>
          </div>
          <div className="relative shrink-0" ref={menuRef}>
            <button onClick={() => setShowMenu(!showMenu)} aria-label="Más acciones" aria-haspopup="menu" aria-expanded={showMenu} className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>
            </button>
            {showMenu && (
              <div role="menu" className="absolute right-0 top-full mt-1 w-52 bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 overflow-hidden">
                {[
                  { label: 'Editar informe', onClick: onEdit },
                  ...(nextStatus ? [{ label: nextStatus.label, onClick: () => onChangeStatus(nextStatus.status) }] : []),
                  ...(report.status !== 'borrador' ? [{ label: 'Exportar Word / PDF', onClick: onExport }] : []),
                  { label: quote ? 'Abrir cotización' : 'Crear cotización', onClick: onQuote },
                  { label: 'Duplicar', onClick: onDuplicate },
                ].map(item => (
                  <button key={item.label} role="menuitem" onClick={() => { item.onClick(); setShowMenu(false); }} className="w-full text-left px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50">{item.label}</button>
                ))}
                <div className="border-t border-slate-100 mt-1 pt-1">
                  <button role="menuitem" onClick={() => { onDelete(); setShowMenu(false); }} className="w-full text-left px-3.5 py-2 text-sm text-danger hover:bg-danger-surface">Eliminar</button>
                </div>
              </div>
            )}
          </div>
        </div>

        <h3 className="font-bold text-slate-900 text-sm leading-snug mb-1 line-clamp-2">{report.projectName || 'Proyecto sin nombre'}</h3>
        <p className="text-xs text-slate-500 mb-0.5 truncate">📍 {[report.address, report.commune].filter(Boolean).join(', ') || 'Sin dirección'}</p>
        <p className="text-xs text-slate-400 mb-2 truncate">{report.client || 'Sin cliente'}</p>

        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {high > 0 && <span className="rounded bg-danger-surface px-1.5 py-0.5 text-danger">{high} hallazgo(s) crítico(s)</span>}
          {failed > 0 && <span className="rounded bg-danger-surface px-1.5 py-0.5 text-danger">{failed} ensayo(s) no conforme(s)</span>}
          {quote && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-accent-dark">Cot. N° {quote.data.number} · {clp(quote.total)}</span>}
          {report.exportHistory.length > 0 && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-500">v{report.exportHistory[report.exportHistory.length - 1].version}</span>}
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
          <p className="text-xs text-slate-400">{inspection}</p>
          <div className="flex gap-1.5">
            <button onClick={onEdit} className="px-2.5 py-1.5 text-xs font-semibold text-primary bg-primary-surface hover:bg-primary hover:text-white rounded-lg transition-colors">{report.status === 'borrador' ? 'Continuar' : 'Editar'}</button>
            {report.status !== 'borrador' && <button onClick={onExport} className="px-2.5 py-1.5 text-xs font-semibold text-white bg-primary hover:bg-primary-light rounded-lg transition-colors">Exportar</button>}
            <button onClick={onQuote} className="px-2.5 py-1.5 text-xs font-semibold text-accent-dark bg-accent/10 hover:bg-accent/20 rounded-lg transition-colors">{quote ? 'Cotización' : 'Cotizar'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
