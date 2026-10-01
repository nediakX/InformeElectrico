import { supabase } from './supabase';
import { DocumentSend } from '../types';

/** Tamaño máximo del adjunto (el proveedor de correo acepta hasta ~40 MB; dejamos margen). */
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
export const MAX_RECIPIENTS = 5;

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** "a@b.cl; c@d.cl, e@f.cl" → lista limpia sin duplicados. */
export function parseRecipients(text: string): { valid: string[]; invalid: string[] } {
  const parts = text.split(/[\s,;]+/).map(p => p.trim().toLowerCase()).filter(Boolean);
  const unique = Array.from(new Set(parts));
  return { valid: unique.filter(p => EMAIL_RE.test(p)), invalid: unique.filter(p => !EMAIL_RE.test(p)) };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export interface SendRequest {
  kind: DocumentSend['kind'];
  reportId?: string | null;
  quoteId?: string | null;
  to: string[];
  subject: string;
  message: string;
  file: { blob: Blob; filename: string };
}

/** Envía el documento como adjunto vía la función `send-document` y devuelve el registro del envío. */
export async function sendDocumentEmail(req: SendRequest): Promise<DocumentSend> {
  if (!req.to.length) throw new Error('Agrega al menos un destinatario.');
  if (req.to.length > MAX_RECIPIENTS) throw new Error(`Máximo ${MAX_RECIPIENTS} destinatarios por envío.`);
  if (req.file.blob.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('El archivo pesa más de 15 MB. Exporta en PDF o reduce la cantidad de fotos.');
  }
  const content = await blobToBase64(req.file.blob);
  const { data, error } = await supabase.functions.invoke('send-document', {
    body: {
      kind: req.kind,
      reportId: req.reportId ?? null,
      quoteId: req.quoteId && !req.quoteId.startsWith('local-') ? req.quoteId : null,
      to: req.to,
      subject: req.subject,
      message: req.message,
      attachment: { filename: req.file.filename, content },
    },
  });
  if (error) {
    let message = 'No se pudo enviar el correo.';
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) message = body.error;
    } catch { /* sin cuerpo JSON */ }
    if (message === 'No se pudo enviar el correo.' && /not found|failed to send|fetch/i.test(error.message)) {
      message = 'El envío por correo aún no está activado en el servidor.';
    }
    throw new Error(message);
  }
  return (data as { send: DocumentSend }).send;
}

interface SendRow {
  id: string;
  kind: DocumentSend['kind'];
  report_id: string | null;
  quote_id: string | null;
  recipients: string[];
  subject: string;
  filename: string;
  sent_at: string;
}

/** Historial de envíos de un informe o una cotización (vacío si la tabla aún no existe). */
export async function fetchSends(filter: { reportId?: string; quoteId?: string }): Promise<DocumentSend[]> {
  let query = supabase.from('document_sends').select('*').order('sent_at', { ascending: false }).limit(20);
  if (filter.quoteId) query = query.eq('quote_id', filter.quoteId);
  else if (filter.reportId) query = query.eq('report_id', filter.reportId).eq('kind', 'informe');
  else return [];
  const { data, error } = await query;
  if (error) return [];
  return (data as SendRow[]).map(r => ({
    id: r.id, kind: r.kind, reportId: r.report_id, quoteId: r.quote_id,
    recipients: r.recipients, subject: r.subject, filename: r.filename, sentAt: r.sent_at,
  }));
}
