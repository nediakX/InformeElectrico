// Supabase Edge Function: consulta razón social, giro y domicilio de una EMPRESA por RUT.
//
// - La clave del proveedor vive solo aquí, como secret SII_API_KEY (nunca en el navegador).
// - Solo responde a usuarios con sesión iniciada en InfoElec.
// - Solo consulta RUT de personas jurídicas (cuerpo >= 50.000.000); nunca de personas naturales.
// - Cachea 30 días por RUT y limita las consultas diarias por usuario.
//
// Despliegue:  supabase functions deploy rut-empresa
// Secret:      supabase secrets set SII_API_KEY=<clave>   (o desde el panel → Edge Functions → Secrets)

import { createClient } from 'jsr:@supabase/supabase-js@2';

const PROVIDER_URL = 'https://api-sii-chile.webempresario.com/v1/';
const CACHE_DAYS = 30;
const DAILY_LIMIT = 40;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function cleanRut(rut: string): string {
  return rut.replace(/[^0-9kK]/g, '').toUpperCase();
}

function verifier(body: string): string {
  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const dv = 11 - (sum % 11);
  return dv === 11 ? '0' : dv === 10 ? 'K' : String(dv);
}

interface ProviderData {
  RUT: number;
  DV: string;
  TIPO?: string;
  RAZON_SOCIAL?: string;
  FECHA_INICIO_VIG?: string;
  FECHA_TG_VIG?: string;
  actividades?: { CODIGO_ACTIVIDAD: number; DESC_ACTIVIDAD: string; FECHA_ACTECO?: string }[];
  domicilios?: { CALLE?: string; NUMERO?: string; COMUNA?: string; REGION?: string; TIPO_DIRECCION?: string }[];
}

/** Solo los campos que usa la app; nada más se guarda en la caché. */
function toCompany(rut: string, d: ProviderData) {
  const home = d.domicilios?.find(x => /matriz/i.test(x.TIPO_DIRECCION ?? '')) ?? d.domicilios?.[0];
  return {
    rut,
    name: (d.RAZON_SOCIAL ?? '').trim(),
    type: d.TIPO ?? '',
    startDate: d.FECHA_INICIO_VIG ?? '',
    endDate: d.FECHA_TG_VIG ?? '', // con fecha = término de giro
    activities: (d.actividades ?? []).map(a => ({ code: a.CODIGO_ACTIVIDAD, description: a.DESC_ACTIVIDAD })),
    address: home ? [home.CALLE, home.NUMERO].filter(Boolean).join(' ').trim() : '',
    commune: home?.COMUNA ?? '',
    region: home?.REGION ?? '',
  };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' });

  // 1) Sesión obligatoria.
  const authHeader = req.headers.get('Authorization') ?? '';
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: auth } = await asUser.auth.getUser();
  if (!auth?.user) return json(401, { error: 'Debes iniciar sesión.' });

  // 2) RUT válido y de empresa.
  let rutInput = '';
  try {
    rutInput = String((await req.json())?.rut ?? '');
  } catch {
    return json(400, { error: 'Solicitud inválida.' });
  }
  const clean = cleanRut(rutInput);
  const body = clean.slice(0, -1);
  if (!/^\d{7,8}$/.test(body) || verifier(body) !== clean.slice(-1)) return json(400, { error: 'El RUT no es válido.' });
  if (Number(body) < 50_000_000) return json(400, { error: 'Solo se consultan RUT de empresas (personas jurídicas).' });
  const rut = `${body}-${clean.slice(-1)}`;

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // 3) Caché.
  const { data: cached } = await admin.from('company_lookup_cache').select('data, fetched_at').eq('rut', rut).maybeSingle();
  if (cached && Date.now() - new Date(cached.fetched_at).getTime() < CACHE_DAYS * 864e5) {
    return json(200, { company: cached.data, cached: true });
  }

  // 4) Límite diario por usuario (solo cuenta consultas al proveedor).
  const { data: used, error: usageError } = await admin.rpc('bump_company_lookup_usage', { p_user: auth.user.id });
  if (usageError) return json(500, { error: 'No se pudo registrar la consulta.' });
  if ((used as number) > DAILY_LIMIT) return json(429, { error: `Alcanzaste el límite de ${DAILY_LIMIT} consultas de empresas por día.` });

  // 5) Proveedor.
  const apiKey = Deno.env.get('SII_API_KEY');
  if (!apiKey) return json(503, { error: 'La consulta de empresas no está configurada (falta SII_API_KEY).' });
  let response: Response;
  try {
    response = await fetch(PROVIDER_URL + rut, { headers: { 'X-Api-Key': apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
  } catch {
    return json(504, { error: 'El servicio del SII no respondió. Intenta de nuevo.' });
  }
  if (response.status === 404) return json(404, { error: 'El RUT no figura en el registro del SII.' });
  if (response.status === 401) return json(503, { error: 'La clave del servicio de consulta no es válida.' });
  if (response.status === 429) return json(429, { error: 'Se agotaron las consultas del servicio. Revisa el saldo.' });
  if (!response.ok) return json(502, { error: 'El servicio de consulta falló.' });

  const payload = await response.json().catch(() => null);
  if (!payload?.success || !payload?.data) return json(404, { error: 'El RUT no figura en el registro del SII.' });

  const company = toCompany(rut, payload.data as ProviderData);
  await admin.from('company_lookup_cache').upsert({ rut, data: company, fetched_at: new Date().toISOString() });
  return json(200, { company, cached: false });
});
