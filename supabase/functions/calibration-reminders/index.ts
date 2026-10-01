// Supabase Edge Function: avisa por correo los instrumentos cuya calibración vence
// en los próximos 30 días (o ya venció y no se avisó). La ejecuta pg_cron una vez
// al día (ver supabase/migrations/20261003_correo_firmas_plantillas.sql, punto 4).
//
// - No usa sesión de usuario: la protege el header x-cron-secret (secret CRON_SECRET).
// - Envía UN correo por usuario con todos sus instrumentos por vencer.
// - instruments.calibration_reminder_for evita repetir el aviso para la misma calibración.
// - Considera vigencia de 12 meses desde la fecha de calibración registrada.
//
// Despliegue: supabase functions deploy calibration-reminders --no-verify-jwt
// Secrets:    CRON_SECRET (mismo valor guardado en Vault), RESEND_API_KEY, RESEND_FROM

import { createClient } from 'jsr:@supabase/supabase-js@2';

const WARN_DAYS = 30;
const DAY = 864e5;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Comparación en tiempo constante para el secreto compartido. */
function safeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const cl = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}-${m}-${y}`; };

interface InstrumentRow {
  id: string;
  user_id: string;
  name: string;
  model: string | null;
  serial_number?: string | null;
  calibration_date: string;
  calibration_reminder_for: string | null;
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' });
  const expected = Deno.env.get('CRON_SECRET') ?? '';
  if (!expected || !safeEqual(req.headers.get('x-cron-secret') ?? '', expected)) return json(401, { error: 'No autorizado.' });

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM');
  if (!apiKey || !from) return json(503, { error: 'Faltan RESEND_API_KEY o RESEND_FROM.' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const today = new Date();
  // Vence dentro de 30 días ⇔ calibración hace más de (365 - 30) días.
  const cutoff = isoDay(new Date(today.getTime() - (365 - WARN_DAYS) * DAY));

  const { data, error } = await admin
    .from('instruments')
    .select('id, user_id, name, model, serial_number, calibration_date, calibration_reminder_for')
    .eq('selected', true)
    .not('calibration_date', 'is', null)
    .lte('calibration_date', cutoff);
  if (error) return json(500, { error: error.message });

  // Solo los que no tienen aviso para ESTA fecha de calibración.
  const pending = (data as InstrumentRow[]).filter(i => i.calibration_reminder_for !== i.calibration_date);
  const byUser = new Map<string, InstrumentRow[]>();
  pending.forEach(i => byUser.set(i.user_id, [...(byUser.get(i.user_id) ?? []), i]));

  let sent = 0;
  const failures: string[] = [];
  for (const [userId, items] of byUser) {
    const { data: profile } = await admin.from('profiles').select('name, email').eq('id', userId).maybeSingle();
    const email = profile?.email;
    if (!email) { failures.push(`${userId}: sin correo`); continue; }

    const rows = items
      .map(i => {
        const due = new Date(new Date(i.calibration_date).getTime() + 365 * DAY);
        const days = Math.ceil((due.getTime() - today.getTime()) / DAY);
        return { ...i, due: isoDay(due), days };
      })
      .sort((a, b) => a.days - b.days);
    const expired = rows.filter(r => r.days < 0).length;
    const subject = expired
      ? `Calibración vencida: ${expired} instrumento(s) requieren calibración`
      : `Calibración por vencer: ${rows.length} instrumento(s) en los próximos ${WARN_DAYS} días`;
    const tableRows = rows.map(r => `<tr>
<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0">${escapeHtml(r.name)}${r.model ? `<br><span style="color:#64748b;font-size:12px">${escapeHtml(r.model)}${r.serial_number ? ` · N° ${escapeHtml(r.serial_number)}` : ''}</span>` : ''}</td>
<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0">${cl(r.calibration_date)}</td>
<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-weight:bold;color:${r.days < 0 ? '#b91c1c' : '#b45309'}">${cl(r.due)} (${r.days < 0 ? `venció hace ${-r.days} días` : r.days === 0 ? 'vence hoy' : `en ${r.days} días`})</td>
</tr>`).join('');
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1e293b;line-height:1.5">
<p>Hola${profile?.name ? ` ${escapeHtml(String(profile.name).split(' ')[0])}` : ''}:</p>
<p>Estos instrumentos marcados como habituales en InfoElec necesitan calibración. Un informe con instrumentos de calibración vencida pierde validez ante la SEC y el cliente.</p>
<table style="border-collapse:collapse;font-size:13px;margin:12px 0">
<thead><tr style="background:#eef4fb;text-align:left"><th style="padding:6px 10px">Instrumento</th><th style="padding:6px 10px">Última calibración</th><th style="padding:6px 10px">Vence</th></tr></thead>
<tbody>${tableRows}</tbody></table>
<p>Cuando recibas el nuevo certificado, actualiza la fecha en InfoElec → Mi perfil → Instrumentos.</p>
<p style="color:#94a3b8;font-size:11px">Aviso automático de InfoElec. Se envía una sola vez por cada fecha de calibración.</p>
</div>`;

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email], subject, html }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) { failures.push(`${userId}: Resend ${res.status}`); continue; }
    } catch {
      failures.push(`${userId}: sin respuesta de Resend`);
      continue;
    }
    sent += 1;
    // Marca cada instrumento como avisado para su fecha de calibración actual.
    await Promise.all(rows.map(r => admin.from('instruments').update({ calibration_reminder_for: r.calibration_date }).eq('id', r.id)));
  }

  return json(200, { users: byUser.size, emails: sent, failures });
});
