import { useEffect, useRef, useState } from 'react';
import { DocumentSend } from '../types';
import { MAX_RECIPIENTS, fetchSends, parseRecipients, sendDocumentEmail } from '../lib/email';
import { friendlyError } from '../lib/errors';

interface Props {
  kind: DocumentSend['kind'];
  title: string;
  reportId?: string | null;
  quoteId?: string | null;
  defaultTo: string;
  defaultSubject: string;
  defaultMessage: string;
  /** Formatos que se pueden adjuntar; el primero es el predeterminado. */
  formats: { id: string; label: string }[];
  buildFile: (format: string) => Promise<{ blob: Blob; filename: string }>;
  onSent: (send: DocumentSend) => void;
  onClose: () => void;
}

export default function SendEmailModal({ kind, title, reportId, quoteId, defaultTo, defaultSubject, defaultMessage, formats, buildFile, onSent, onClose }: Props) {
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState(defaultMessage);
  const [format, setFormat] = useState(formats[0]?.id ?? 'pdf');
  const [status, setStatus] = useState<'idle' | 'building' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const [history, setHistory] = useState<DocumentSend[]>([]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busy = status === 'building' || status === 'sending';

  useEffect(() => {
    let active = true;
    fetchSends({ reportId: reportId ?? undefined, quoteId: quoteId ?? undefined }).then(list => { if (active) setHistory(list); });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', esc);
    return () => { active = false; document.removeEventListener('keydown', esc); };
  }, [reportId, quoteId]);

  const { valid, invalid } = parseRecipients(to);

  const send = async () => {
    setError('');
    if (invalid.length) { setError(`Correo no válido: ${invalid.join(', ')}`); return; }
    if (!valid.length) { setError('Agrega al menos un destinatario.'); return; }
    if (valid.length > MAX_RECIPIENTS) { setError(`Máximo ${MAX_RECIPIENTS} destinatarios.`); return; }
    if (!subject.trim()) { setError('Escribe un asunto.'); return; }
    try {
      setStatus('building');
      const file = await buildFile(format);
      setStatus('sending');
      const sent = await sendDocumentEmail({ kind, reportId, quoteId, to: valid, subject, message, file });
      setHistory(list => [sent, ...list]);
      onSent(sent);
      setStatus('sent');
    } catch (e) {
      setError(friendlyError(e));
      setStatus('idle');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="send-title">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-center justify-between bg-primary px-5 py-4 text-white">
          <div className="min-w-0">
            <p id="send-title" className="font-bold">Enviar por correo</p>
            <p className="truncate text-xs text-primary-surface/60">{title}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Cerrar" className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-light/50 hover:bg-primary-light">✕</button>
        </div>

        <div className="space-y-4 p-5">
          {status === 'sent' ? (
            <div className="py-6 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-success-surface text-2xl text-success">✓</div>
              <p className="font-bold text-slate-900">Correo enviado</p>
              <p className="mt-1 text-sm text-slate-500">a {valid.join(', ')}</p>
              <button type="button" onClick={onClose} className="mt-5 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white">Listo</button>
            </div>
          ) : (
            <>
              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Para</span>
                <input value={to} onChange={e => setTo(e.target.value)} placeholder="cliente@empresa.cl, otro@empresa.cl" inputMode="email" autoCapitalize="none" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-primary/50 focus:bg-white" />
                <span className="mt-1 block text-[11px] text-slate-400">Separa varios correos con coma (máximo {MAX_RECIPIENTS}). Las respuestas llegarán a tu correo.</span>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Asunto</span>
                <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={200} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-primary/50 focus:bg-white" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-600">Mensaje</span>
                <textarea value={message} onChange={e => setMessage(e.target.value)} rows={6} maxLength={5000} className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-primary/50 focus:bg-white" />
              </label>
              {formats.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 text-xs" role="radiogroup" aria-label="Archivo adjunto">
                  <span className="font-bold uppercase tracking-wide text-slate-600">Adjuntar</span>
                  {formats.map(f => (
                    <button key={f.id} type="button" role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} className={`rounded-full px-3 py-1 font-semibold ${format === f.id ? 'bg-primary text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>{f.label}</button>
                  ))}
                </div>
              )}
              {error && <p role="alert" className="rounded-lg bg-danger-surface px-3 py-2 text-sm text-danger">{error}</p>}
              <button type="button" onClick={() => void send()} disabled={busy} className="w-full rounded-xl bg-primary py-3 text-sm font-semibold text-white hover:bg-primary-light disabled:opacity-70">
                {status === 'building' ? 'Generando documento…' : status === 'sending' ? 'Enviando…' : 'Enviar'}
              </button>
            </>
          )}

          {history.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Envíos anteriores</p>
              <ul className="max-h-40 space-y-1.5 overflow-y-auto">
                {history.map(h => (
                  <li key={h.id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <p className="font-semibold text-slate-700">{new Date(h.sentAt).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                    <p className="truncate text-slate-500">a {h.recipients.join(', ')} · {h.filename}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
