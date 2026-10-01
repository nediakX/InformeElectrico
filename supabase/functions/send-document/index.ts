// Supabase Edge Function: envía un informe o una cotización por correo (Resend)
// y deja registro del envío en public.document_sends.
//
// - Solo usuarios con sesión; solo documentos (informe/cotización) de su propia cuenta.
// - La clave del proveedor vive aquí como secret RESEND_API_KEY.
// - RESEND_FROM = remitente verificado en Resend, ej. "CM Ingenierías <informes@tudominio.cl>".
// - Responde al correo del usuario (reply_to), así el cliente contesta a quien envió.
// - Límite: 5 destinatarios por envío, 30 envíos por usuario al día, adjunto de hasta 15 MB.
//
// Despliegue: supabase functions deploy send-document
// Secrets:    supabase secrets set RESEND_API_KEY=... RESEND_FROM="CM Ingenierías <informes@tudominio.cl>"

import { createClient } from 'jsr:@supabase/supabase-js@2';

const MAX_RECIPIENTS = 5;
const DAILY_LIMIT = 30;
const MAX_BASE64_CHARS = Math.ceil((15 * 1024 * 1024 * 4) / 3) + 4;
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const safeFilename = (name: string) =>
  name.replace(/[^\w.\- ()áéíóúñÁÉÍÓÚÑ]/g, '_').slice(0, 120) || 'documento.pdf';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' });

  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: auth } = await asUser.auth.getUser();
  const user = auth?.user;
  if (!user) return json(401, { error: 'Debes iniciar sesión.' });

  let body: {
    kind?: string; reportId?: string | null; quoteId?: string | null; to?: string[];
    subject?: string; message?: string; attachment?: { filename?: string; content?: string };
  };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Solicitud inválida.' });
  }

  const kind = body.kind === 'cotizacion' ? 'cotizacion' : body.kind === 'informe' ? 'informe' : null;
  const to = Array.from(new Set((body.to ?? []).map(t => String(t).trim().toLowerCase()).filter(Boolean)));
  const subject = String(body.subject ?? '').trim().slice(0, 200);
  const message = String(body.message ?? '').slice(0, 5000);
  const content = body.attachment?.content ?? '';
  const filename = safeFilename(String(body.attachment?.filename ?? ''));

  if (!kind) return json(400, { error: 'Tipo de documento inválido.' });
  if (!to.length || to.length > MAX_RECIPIENTS || !to.every(t => EMAIL_RE.test(t))) {
    return json(400, { error: `Revisa los destinatarios (máximo ${MAX_RECIPIENTS} correos válidos).` });
  }
  if (!subject) return json(400, { error: 'Falta el asunto.' });
  if (!content || content.length > MAX_BASE64_CHARS || !/^[A-Za-z0-9+/=]+$/.test(content)) {
    return json(400, { error: 'El adjunto no es válido o supera 15 MB.' });
  }

  // El documento debe pertenecer al usuario (RLS lo garantiza al consultar como él).
  if (body.reportId) {
    const { data } = await asUser.from('reports').select('id').eq('id', body.reportId).maybeSingle();
    if (!data) return json(403, { error: 'No tienes acceso a ese informe.' });
  }
  if (body.quoteId) {
    const { data } = await asUser.from('quotes').select('id').eq('id', body.quoteId).maybeSingle();
    if (!data) return json(403, { error: 'No tienes acceso a esa cotización.' });
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  const { count } = await admin.from('document_sends').select('id', { count: 'exact', head: true })
    .eq('user_id', user.id).gte('sent_at', since.toISOString());
  if ((count ?? 0) >= DAILY_LIMIT) return json(429, { error: `Alcanzaste el límite de ${DAILY_LIMIT} envíos por día.` });

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM');
  if (!apiKey || !from) return json(503, { error: 'El envío por correo no está configurado (faltan RESEND_API_KEY o RESEND_FROM).' });

  const { data: profile } = await admin.from('profiles').select('name, company, phone').eq('id', user.id).maybeSingle();
  const signature = [profile?.name, profile?.company, profile?.phone, user.email].filter(Boolean).map(s => escapeHtml(String(s))).join('<br>');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1e293b;line-height:1.5">
${escapeHtml(message).replace(/\n/g, '<br>')}
<p style="margin-top:24px;color:#475569;font-size:13px">${signature}</p>
<p style="margin-top:16px;color:#94a3b8;font-size:11px">Documento adjunto: ${escapeHtml(filename)}. Enviado con InfoElec.</p>
</div>`;

  let providerId: string | null = null;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to,
        reply_to: user.email ? [user.email] : undefined,
        subject,
        html,
        text: `${message}\n\n${[profile?.name, profile?.company, profile?.phone, user.email].filter(Boolean).join('\n')}`,
        attachments: [{ filename, content }],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = String(result?.message ?? '');
      if (res.status === 403 && /domain|verify/i.test(detail)) {
        return json(502, { error: 'El dominio del remitente no está verificado en Resend.' });
      }
      return json(502, { error: `El servicio de correo rechazó el envío${detail ? `: ${detail}` : '.'}` });
    }
    providerId = result?.id ?? null;
  } catch {
    return json(504, { error: 'El servicio de correo no respondió. Intenta de nuevo.' });
  }

  const { data: row, error: logError } = await admin.from('document_sends').insert({
    user_id: user.id, kind, report_id: body.reportId ?? null, quote_id: body.quoteId ?? null,
    recipients: to, subject, filename, provider_id: providerId,
  }).select('*').single();
  if (logError || !row) {
    // El correo salió; solo falló el registro.
    return json(200, { send: { id: providerId ?? crypto.randomUUID(), kind, reportId: body.reportId ?? null, quoteId: body.quoteId ?? null, recipients: to, subject, filename, sentAt: new Date().toISOString() } });
  }
  return json(200, {
    send: { id: row.id, kind: row.kind, reportId: row.report_id, quoteId: row.quote_id, recipients: row.recipients, subject: row.subject, filename: row.filename, sentAt: row.sent_at },
  });
});
