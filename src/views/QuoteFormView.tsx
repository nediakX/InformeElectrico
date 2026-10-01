import { useEffect, useMemo, useRef, useState } from 'react';
import { Quote, QuoteCategory, QuoteData, QuoteLine, QuoteStatus, Report, UserProfile } from '../types';
import {
  LINE_CATALOG, QUOTE_CATEGORIES, QUOTE_UNITS, SCENARIOS, amountInWords, clp, computeQuote, defaultQuoteData,
  lineTotal, linesFromReport, newQuoteLine, nextQuoteNumber, num, saveQuote,
} from '../lib/quotes';
import { CATEGORICAL } from '../lib/palette';
import { Issuer } from '../lib/company';
import { formatRut, isValidRut } from '../lib/security';

interface Props {
  report: Report;
  user: UserProfile;
  issuer: Issuer;
  quote: Quote | null;
  allQuotes: Quote[];
  showToast: (msg: string, type?: 'success' | 'info' | 'error' | 'warning') => void;
  onSaved: (quote: Quote) => void;
  onBack: () => void;
}

const STATUS_OPTIONS: { value: QuoteStatus; label: string }[] = [
  { value: 'borrador', label: 'Borrador' },
  { value: 'enviada', label: 'Enviada al cliente' },
  { value: 'aceptada', label: 'Aceptada' },
  { value: 'rechazada', label: 'Rechazada' },
];

const input = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-primary/50 focus:bg-white focus:ring-2 focus:ring-primary/10';
const cellInput = 'w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-primary/50';

const defaultsKey = (userId: string) => `infoelec-quote-defaults-${userId}`;

export default function QuoteFormView({ report, user, issuer, quote, allQuotes, showToast, onSaved, onBack }: Props) {
  const draftKey = `infoelec-quote-${report.id}-${quote?.id ?? 'nueva'}`;
  const [data, setData] = useState<QuoteData>(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) || 'null') as QuoteData | null;
      if (draft?.lines) return draft;
    } catch { /* borrador corrupto */ }
    if (quote) return quote.data;
    const base = defaultQuoteData(report, user, nextQuoteNumber(allQuotes, 500));
    try {
      const remembered = JSON.parse(localStorage.getItem(defaultsKey(user.id)) || '{}');
      base.commercial = { ...base.commercial, ...remembered.commercial };
      if (remembered.params) base.params = { ...base.params, ...remembered.params };
    } catch { /* sin preferencias guardadas */ }
    base.lines = linesFromReport(report);
    return base;
  });
  const [status, setStatus] = useState<QuoteStatus>(quote?.status ?? 'borrador');
  const [quoteId, setQuoteId] = useState<string | undefined>(quote?.id);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  // Referencia = lo que está guardado en la nube. Una cotización nueva o un
  // borrador recuperado del dispositivo cuentan como cambios pendientes.
  const initialJson = useRef(quote ? JSON.stringify(quote.data) : '');
  const [dirty, setDirty] = useState(() => JSON.stringify(data) !== initialJson.current);
  const [showCatalog, setShowCatalog] = useState(false);
  const totals = useMemo(() => computeQuote(data), [data]);

  useEffect(() => {
    // Comparación por contenido: en StrictMode el efecto corre dos veces al montar.
    if (JSON.stringify(data) === initialJson.current) return;
    setDirty(true);
    try { localStorage.setItem(draftKey, JSON.stringify(data)); } catch { /* storage lleno */ }
  }, [data, draftKey]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const patch = (p: Partial<QuoteData>) => setData(d => ({ ...d, ...p }));
  const patchClient = (p: Partial<QuoteData['client']>) => setData(d => ({ ...d, client: { ...d.client, ...p } }));
  const patchCommercial = (p: Partial<QuoteData['commercial']>) => setData(d => ({ ...d, commercial: { ...d.commercial, ...p } }));
  const patchParams = (p: Partial<QuoteData['params']>) => setData(d => ({ ...d, params: { ...d.params, ...p } }));
  const updateLine = (id: string, p: Partial<QuoteLine>) => setData(d => ({ ...d, lines: d.lines.map(l => (l.id === id ? { ...l, ...p } : l)) }));
  const removeLine = (id: string) => setData(d => ({ ...d, lines: d.lines.filter(l => l.id !== id) }));
  const duplicateLine = (line: QuoteLine) => setData(d => {
    const idx = d.lines.findIndex(l => l.id === line.id);
    return { ...d, lines: [...d.lines.slice(0, idx + 1), { ...line, id: newQuoteLine().id }, ...d.lines.slice(idx + 1)] };
  });
  const lastSection = data.lines[data.lines.length - 1]?.section ?? '1.0 Suministro e instalación';
  const addLine = (p: Partial<QuoteLine> = {}) => setData(d => ({ ...d, lines: [...d.lines, newQuoteLine({ section: lastSection, ...p })] }));
  const sections = Array.from(new Set(data.lines.map(l => l.section.trim()).filter(Boolean)));

  const importFromReport = () => {
    const imported = linesFromReport(report).filter(l => !data.lines.some(x => x.description === l.description));
    if (!imported.length) { showToast('No hay partidas nuevas para importar desde el informe.', 'info'); return; }
    setData(d => ({ ...d, lines: [...d.lines, ...imported] }));
    showToast(`${imported.length} partida(s) importadas desde el informe. Completa sus precios.`, 'success');
  };

  const validate = (): string | null => {
    if (!data.number.trim()) return 'Indica el número de la cotización.';
    if (allQuotes.some(q => q.id !== quoteId && q.data.number === data.number.trim())) return `Ya existe otra cotización N° ${data.number}.`;
    if (data.client.rut && !isValidRut(data.client.rut)) return 'El RUT del cliente no es válido.';
    if (data.client.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.client.email)) return 'El correo del cliente no es válido.';
    if (data.lines.some(l => num(l.quantity) < 0 || num(l.unitPrice) < 0)) return 'Hay cantidades o precios negativos.';
    return null;
  };

  const save = async (): Promise<boolean> => {
    const problem = validate();
    if (problem) { showToast(problem, 'error'); return false; }
    setSaving(true);
    try {
      const saved = await saveQuote(user.id, { id: quoteId, reportId: report.id, status, data, total: totals.total });
      setQuoteId(saved.id);
      initialJson.current = JSON.stringify(data);
      onSaved(saved);
      setDirty(false);
      try {
        localStorage.removeItem(draftKey);
        localStorage.setItem(defaultsKey(user.id), JSON.stringify({ commercial: { paymentTerms: data.commercial.paymentTerms, validity: data.commercial.validity, bankInfo: data.commercial.bankInfo, currency: data.commercial.currency }, params: data.params }));
      } catch { /* sin storage */ }
      showToast(`Cotización N° ${data.number} guardada`, 'success');
      return true;
    } catch (e) {
      showToast(`No se pudo guardar: ${(e as Error).message}`, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const doExport = async (kind: 'xlsx' | 'pdf') => {
    const problem = validate();
    if (problem) { showToast(problem, 'error'); return; }
    if (!data.lines.some(l => lineTotal(l) > 0)) { showToast('Agrega al menos una partida con precio antes de exportar.', 'warning'); return; }
    setExporting(kind);
    try {
      const { exportQuoteExcel, exportQuotePdf } = await import('../lib/quoteExport');
      if (kind === 'xlsx') await exportQuoteExcel(data, issuer);
      else await exportQuotePdf(data, issuer);
      if (dirty) await save();
    } catch (e) {
      showToast(`No se pudo generar el archivo: ${(e as Error).message}`, 'error');
    } finally {
      setExporting(null);
    }
  };

  const rutInvalid = data.client.rut.length > 3 && !isValidRut(data.client.rut);
  const maxCategory = Math.max(...totals.byCategory.map(c => c.total), 1);

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-30 bg-primary text-white shadow-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <button onClick={() => { if (!dirty || window.confirm('Hay cambios sin guardar en la nube (quedan como borrador en este dispositivo). ¿Salir igual?')) onBack(); }} className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-light/50 hover:bg-primary-light" aria-label="Volver">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Cotización N° {data.number || '—'}{dirty && <span className="ml-2 text-xs font-normal text-accent">• cambios sin guardar</span>}</p>
            <p className="truncate text-xs text-primary-surface/60">{report.projectName}</p>
          </div>
          <button onClick={() => void save()} disabled={saving} className="rounded-lg bg-accent px-3 py-2 text-xs font-bold text-primary-dark hover:bg-accent-dark disabled:opacity-60">{saving ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 pb-28 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          <Section title="Encabezado" hint="Número correlativo, reemplazo y estado de la propuesta.">
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="N° cotización"><input className={input} value={data.number} onChange={e => patch({ number: e.target.value.replace(/[^\dA-Za-z-]/g, '') })} /></Field>
              <Field label="En reemplazo de N°"><input className={input} value={data.replaces} onChange={e => patch({ replaces: e.target.value.replace(/[^\dA-Za-z-]/g, '') })} placeholder="Opcional" /></Field>
              <Field label="Fecha"><input type="date" className={input} value={data.date} onChange={e => patch({ date: e.target.value })} /></Field>
              <Field label="Estado">
                <select className={input} value={status} onChange={e => { setStatus(e.target.value as QuoteStatus); setDirty(true); }}>
                  {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Field>
            </div>
            <div className="mt-4"><Field label="Título del servicio"><input className={input} value={data.title} maxLength={200} onChange={e => patch({ title: e.target.value })} placeholder="Ej. Mantención y normalización eléctrica de casas y B/C" /></Field></div>
          </Section>

          <Section title="Datos del cliente" hint="Tomados del informe; puedes ajustarlos.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre o razón social"><input className={input} value={data.client.name} onChange={e => patchClient({ name: e.target.value })} /></Field>
              <Field label="RUT">
                <input className={`${input} ${rutInvalid ? 'border-warning' : ''}`} value={data.client.rut} maxLength={12} onChange={e => patchClient({ rut: e.target.value })} onBlur={() => data.client.rut && patchClient({ rut: formatRut(data.client.rut) })} placeholder="76.123.456-7" />
                {rutInvalid && <p className="mt-1 text-xs text-warning">RUT inválido.</p>}
              </Field>
              <Field label="Contacto"><input className={input} value={data.client.contact} onChange={e => patchClient({ contact: e.target.value })} placeholder="Nombre de quien recibe" /></Field>
              <Field label="Correo"><input type="email" className={input} value={data.client.email} onChange={e => patchClient({ email: e.target.value })} placeholder="contacto@cliente.cl" /></Field>
              <Field label="Teléfono"><input className={input} value={data.client.phone} onChange={e => patchClient({ phone: e.target.value })} placeholder="+56 9..." /></Field>
              <Field label="Dirección de la obra"><input className={input} value={data.client.address} onChange={e => patchClient({ address: e.target.value })} /></Field>
            </div>
          </Section>

          <Section title="Alcances de la cotización" hint="Qué incluye la propuesta. Una línea por punto.">
            <ListEditor items={data.scope} onChange={scope => patch({ scope })} placeholder="Agregar alcance…" />
          </Section>

          <Section title="Cuadro de precios" hint="Agrupa por sección (1.0, 2.0…). La numeración de ítems se genera sola al exportar.">
            <div className="mb-3 flex flex-wrap gap-2">
              <button type="button" onClick={importFromReport} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-primary-dark hover:bg-accent-dark">⚡ Importar desde el informe</button>
              <button type="button" onClick={() => setShowCatalog(v => !v)} aria-expanded={showCatalog} className="rounded-lg border border-primary/20 bg-primary-surface px-3 py-1.5 text-xs font-semibold text-primary">Partidas frecuentes</button>
              <button type="button" onClick={() => addLine()} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-primary">+ Partida</button>
              <button type="button" onClick={() => addLine({ section: `${sections.length + 1}.0 Nueva sección` })} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-primary">+ Sección</button>
            </div>
            {showCatalog && (
              <div className="mb-4 grid gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                {LINE_CATALOG.map(item => (
                  <button key={item.description} type="button" onClick={() => addLine(item)} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-2 text-left text-xs hover:bg-primary-surface">
                    <span className="text-slate-700">{item.description}</span>
                    <span className="shrink-0 font-mono text-slate-400">{clp(num(item.unitPrice))}</span>
                  </button>
                ))}
                <p className="text-[11px] text-slate-400 sm:col-span-2">Precios referenciales: ajústalos a tu proveedor.</p>
              </div>
            )}

            <datalist id="quote-sections">{sections.map(s => <option key={s} value={s} />)}</datalist>
            <div className="overflow-x-auto -mx-1">
              <table className="w-full min-w-[880px] text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="pb-2 pr-2 w-40">Sección</th><th className="pb-2 pr-2 w-28">Categoría</th><th className="pb-2 pr-2">Descripción</th>
                    <th className="pb-2 pr-2 w-20">Unidad</th><th className="pb-2 pr-2 w-16">Cant.</th><th className="pb-2 pr-2 w-24">P. unitario</th>
                    <th className="pb-2 pr-2 w-14">Días</th><th className="pb-2 pr-2 w-24 text-right">Total</th><th className="w-14" />
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map(line => (
                    <tr key={line.id} className="border-b border-slate-100 align-top">
                      <td className="py-1.5 pr-2"><input list="quote-sections" className={cellInput} value={line.section} onChange={e => updateLine(line.id, { section: e.target.value })} aria-label="Sección" /></td>
                      <td className="py-1.5 pr-2">
                        <select className={cellInput} value={line.category} onChange={e => updateLine(line.id, { category: e.target.value as QuoteCategory })} aria-label="Categoría">
                          {QUOTE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                        </select>
                      </td>
                      <td className="py-1.5 pr-2"><textarea rows={1} className={`${cellInput} resize-y`} value={line.description} onChange={e => updateLine(line.id, { description: e.target.value })} placeholder="Material, equipo o servicio" aria-label="Descripción" /></td>
                      <td className="py-1.5 pr-2">
                        <select className={cellInput} value={line.unit} onChange={e => updateLine(line.id, { unit: e.target.value })} aria-label="Unidad">
                          {!QUOTE_UNITS.includes(line.unit) && <option>{line.unit}</option>}
                          {QUOTE_UNITS.map(u => <option key={u}>{u}</option>)}
                        </select>
                      </td>
                      <td className="py-1.5 pr-2"><input className={`${cellInput} text-right`} inputMode="decimal" value={line.quantity} onChange={e => updateLine(line.id, { quantity: e.target.value })} aria-label="Cantidad" /></td>
                      <td className="py-1.5 pr-2"><input className={`${cellInput} text-right ${!num(line.unitPrice) ? 'border-warning/60 bg-warning-surface/40' : ''}`} inputMode="numeric" value={line.unitPrice} onChange={e => updateLine(line.id, { unitPrice: e.target.value })} placeholder="$0" aria-label="Precio unitario" /></td>
                      <td className="py-1.5 pr-2"><input className={`${cellInput} text-right`} inputMode="numeric" value={line.days} onChange={e => updateLine(line.id, { days: e.target.value.replace(/[^\d]/g, '') })} aria-label="Plazo en días" /></td>
                      <td className="py-2.5 pr-2 text-right font-mono font-semibold text-slate-700">{clp(lineTotal(line))}</td>
                      <td className="py-1.5 whitespace-nowrap">
                        <button type="button" onClick={() => duplicateLine(line)} aria-label="Duplicar partida" className="p-1 text-slate-300 hover:text-primary">⧉</button>
                        <button type="button" onClick={() => removeLine(line.id)} aria-label="Eliminar partida" className="p-1 text-slate-300 hover:text-danger">✕</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.lines.length && <p className="py-6 text-center text-sm text-slate-400">Sin partidas. Usa "Importar desde el informe" o agrega una.</p>}
            {data.lines.some(l => !num(l.unitPrice)) && <p className="mt-2 text-xs text-warning">Las celdas resaltadas no tienen precio.</p>}
          </Section>

          <Section title="Formación del precio" hint="Porcentajes sobre el costo directo, igual que en la planilla.">
            <div className="grid gap-4 sm:grid-cols-4">
              {([['generalExpensesPct', 'Gastos generales %'], ['contingencyPct', 'Contingencia %'], ['profitPct', 'Utilidad %'], ['ivaPct', 'IVA %']] as [keyof QuoteData['params'], string][]).map(([key, label]) => (
                <Field key={key} label={label}>
                  <input type="number" min={0} max={100} step={0.5} className={input} value={data.params[key]} onChange={e => patchParams({ [key]: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
                </Field>
              ))}
            </div>
          </Section>

          <Section title="Condiciones comerciales" hint="Se recuerdan para tus próximas cotizaciones.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Moneda"><input className={input} value={data.commercial.currency} onChange={e => patchCommercial({ currency: e.target.value })} /></Field>
              <Field label="Validez">
                <select className={input} value={data.commercial.validity} onChange={e => patchCommercial({ validity: e.target.value })}>
                  {['10 días', '15 días', '30 días', '45 días', '60 días'].map(v => <option key={v}>{v}</option>)}
                </select>
              </Field>
              <Field label="Condiciones de pago"><textarea className={`${input} min-h-20`} value={data.commercial.paymentTerms} onChange={e => patchCommercial({ paymentTerms: e.target.value })} /></Field>
              <Field label="Plazo de entrega / etapas"><textarea className={`${input} min-h-20`} value={data.commercial.deliveryTerm} onChange={e => patchCommercial({ deliveryTerm: e.target.value })} placeholder={totals.maxDays ? `Ej. ${totals.maxDays} días hábiles` : 'Ej. Etapa 1: 30 días hábiles…'} /></Field>
              <div className="sm:col-span-2"><Field label="Datos para transferencia"><textarea className={`${input} min-h-20`} value={data.commercial.bankInfo} onChange={e => patchCommercial({ bankInfo: e.target.value })} placeholder={'Banco – tipo de cuenta\nTitular\nN° de cuenta'} /></Field></div>
            </div>
          </Section>

          <Section title="Exclusiones" hint="Lo que la propuesta no considera.">
            <ListEditor items={data.exclusions} onChange={exclusions => patch({ exclusions })} placeholder="Agregar exclusión…" />
          </Section>

          <Section title="Nota final y firma" hint="Aparece al cierre del PDF, sobre la firma de Mi perfil.">
            <textarea className={`${input} min-h-20`} value={data.notes} onChange={e => patch({ notes: e.target.value })} placeholder="Ej. Se realiza un esfuerzo con respecto a precios unitarios y fechas de cumplimiento…" />
          </Section>
        </div>

        {/* Resumen lateral */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-2xl bg-primary p-5 text-white shadow-lg">
            <p className="text-xs uppercase tracking-wide text-primary-surface/60">Total con IVA</p>
            <p className="mt-1 text-3xl font-black">{clp(totals.total)}</p>
            <p className="mt-1 text-[11px] text-primary-surface/60">{amountInWords(totals.total)}</p>
            <dl className="mt-4 space-y-1.5 text-xs">
              {([
                ['Costo directo', totals.direct], [`Gastos generales ${data.params.generalExpensesPct}%`, totals.generalExpenses],
                [`Contingencia ${data.params.contingencyPct}%`, totals.contingency], [`Utilidad ${data.params.profitPct}%`, totals.profit],
                ['Neto', totals.net], [`IVA ${data.params.ivaPct}%`, totals.iva],
              ] as [string, number][]).map(([label, value]) => (
                <div key={label} className={`flex justify-between ${label === 'Neto' ? 'border-t border-white/20 pt-1.5 font-bold' : 'text-primary-surface/80'}`}>
                  <dt>{label}</dt><dd className="font-mono">{clp(value)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button onClick={() => void doExport('xlsx')} disabled={Boolean(exporting)} className="rounded-xl bg-white/10 px-3 py-2.5 text-xs font-bold hover:bg-white/20 disabled:opacity-60">{exporting === 'xlsx' ? 'Generando…' : 'Excel con gráficos'}</button>
              <button onClick={() => void doExport('pdf')} disabled={Boolean(exporting)} className="rounded-xl bg-accent px-3 py-2.5 text-xs font-bold text-primary-dark hover:bg-accent-dark disabled:opacity-60">{exporting === 'pdf' ? 'Generando…' : 'PDF para cliente'}</button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="mb-3 text-sm font-bold text-slate-800">Costo directo por categoría</p>
            {totals.byCategory.length ? (
              <ul className="space-y-2">
                {totals.byCategory.map(c => (
                  <li key={c.category}>
                    <div className="flex justify-between text-xs"><span className="font-medium text-slate-700">{c.category}</span><span className="text-slate-500">{(c.share * 100).toFixed(1)}% · {clp(c.total)}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100" role="img" aria-label={`${c.category}: ${(c.share * 100).toFixed(1)} %`}>
                      <div className="h-2 rounded-full" style={{ width: `${(c.total / maxCategory) * 100}%`, backgroundColor: `#${CATEGORICAL[QUOTE_CATEGORIES.indexOf(c.category) % CATEGORICAL.length]}` }} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-slate-400">Agrega partidas con precio para ver la distribución.</p>}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="mb-2 text-sm font-bold text-slate-800">Escenarios</p>
            <table className="w-full text-xs">
              <tbody>
                {SCENARIOS.map(s => (
                  <tr key={s.name} className="border-t border-slate-100 first:border-0">
                    <td className="py-1.5 text-slate-600">{s.name} <span className="text-slate-400">×{s.factor}</span></td>
                    <td className="py-1.5 text-right font-mono font-semibold">{clp(totals.net * s.factor * (1 + data.params.ivaPct / 100))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-slate-400">El Excel incluye los escenarios, la formación del precio y 5 gráficos que se actualizan al editar la planilla.</p>
          </div>
        </aside>
      </main>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 border-b border-slate-100 pb-3"><h2 className="font-bold text-slate-900">{title}</h2><p className="mt-1 text-xs text-slate-500">{hint}</p></div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">{label}</span>{children}</label>;
}

function ListEditor({ items, onChange, placeholder }: { items: string[]; onChange: (items: string[]) => void; placeholder: string }) {
  const [text, setText] = useState('');
  const add = () => { if (text.trim()) { onChange([...items, text.trim()]); setText(''); } };
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="mt-2.5 text-accent" aria-hidden="true">•</span>
          <textarea rows={1} value={item} onChange={e => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} className="flex-1 resize-y rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-200" aria-label={`Ítem ${i + 1}`} />
          <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Quitar" className="p-1.5 text-slate-300 hover:text-danger">✕</button>
        </div>
      ))}
      <div className="flex gap-2">
        <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder={placeholder} className="flex-1 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary" />
        <button type="button" onClick={add} className="rounded-lg bg-primary-surface px-3 text-xs font-semibold text-primary">Agregar</button>
      </div>
    </div>
  );
}
