import { supabase } from './supabase';
import { CHILE_REGIONS, COMMUNES_BY_REGION } from '../data/chileLocations';

/** Datos públicos de una empresa según el SII (vía la función `rut-empresa`). */
export interface CompanyInfo {
  rut: string;
  name: string;
  type: string;
  startDate: string;
  /** Con fecha = la empresa tiene término de giro. */
  endDate: string;
  activities: { code: number; description: string }[];
  address: string;
  commune: string;
  region: string;
}

export async function lookupCompany(rut: string): Promise<CompanyInfo> {
  const { data, error } = await supabase.functions.invoke('rut-empresa', { body: { rut } });
  if (error) {
    // La función responde { error } con un mensaje en español; FunctionsHttpError lo trae en `context`.
    let message = 'No se pudo consultar el RUT.';
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) message = body.error;
    } catch { /* respuesta sin cuerpo JSON */ }
    if (/not found|failed to send|fetch/i.test(error.message) && message === 'No se pudo consultar el RUT.') {
      message = 'La consulta de empresas aún no está activada en el servidor.';
    }
    throw new Error(message);
  }
  return (data as { company: CompanyInfo }).company;
}

/** Sin tildes, eñes, mayúsculas ni puntuación, para comparar textos del SII con los de la app. */
const plain = (text: string) =>
  ` ${text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

const STOP_WORDS = new Set(['region', 'de', 'del', 'la', 'los', 'y']);

/** "XIII REGION METROPOLITANA" → "Región Metropolitana"; "VIII REGION DEL BIOBIO" → "Región del Biobío". */
export function matchRegion(siiRegion: string): string | null {
  const text = plain(siiRegion);
  const scored = CHILE_REGIONS.map(region => {
    const words = plain(region).trim().split(' ').filter(w => !STOP_WORDS.has(w));
    return { region, share: words.filter(w => text.includes(` ${w} `)).length / words.length };
  });
  const best = scored.filter(s => s.share > 0).sort((a, b) => b.share - a.share)[0];
  return best ? best.region : null;
}

/** "NUNOA" / "ÑUÑOA" → "Ñuñoa", buscando primero en la región indicada y luego en todo el país. */
export function matchCommune(siiCommune: string, region: string | null): { commune: string; region: string } | null {
  const target = plain(siiCommune);
  const regions = region ? [region, ...CHILE_REGIONS.filter(r => r !== region)] : [...CHILE_REGIONS];
  for (const r of regions) {
    const found = (COMMUNES_BY_REGION[r] ?? []).find(c => plain(c) === target);
    if (found) return { commune: found, region: r };
  }
  return null;
}

/** Dirección con mayúscula inicial por palabra ("AVDA LUIS PASTEUR 5753" → "Avda Luis Pasteur 5753"). */
export function titleCase(text: string): string {
  return text.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, space, letter) => space + letter.toUpperCase());
}
