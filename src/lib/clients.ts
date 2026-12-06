import { Quote, Report } from '../types';
import { cleanRut, isValidRut } from './security';

/**
 * Directorio de clientes armado SOLO con los datos que la propia cuenta ya
 * registró en sus informes y cotizaciones (RLS impide ver los de otras cuentas).
 * No consulta fuentes externas: ver la Política de Seguridad de la Información.
 */
export interface ClientRecord {
  key: string;
  name: string;
  rut: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  commune: string;
  region: string;
  lastUsed: string;
  uses: number;
}

export type RutKind = 'empresa' | 'persona';

/**
 * Los RUT de personas jurídicas suelen comenzar en 50.000.000 o más. Es una
 * convención del SII, no una regla absoluta, así que se muestra solo como pista.
 */
export function rutKind(rut: string): RutKind | null {
  if (!isValidRut(rut)) return null;
  const body = Number(cleanRut(rut).slice(0, -1));
  return body >= 50_000_000 ? 'empresa' : 'persona';
}

/** Sin tildes, mayúsculas ni puntuación: "Fábrica de Hornos Ltda." = "fabrica de hornos ltda". */
const normalizeName = (name: string | null | undefined) =>
  String(name ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();

const keyOf = (name: string, rut: string | undefined) => (isValidRut(rut) ? `rut:${cleanRut(rut)}` : `nombre:${normalizeName(name)}`);

interface Entry extends Partial<ClientRecord> { name: string; rut: string; date: string }

export function buildClientDirectory(reports: Report[], quotes: Quote[]): ClientRecord[] {
  const entries: Entry[] = [
    ...reports
      .filter(r => r.client?.trim())
      .map(r => ({ name: r.client, rut: r.clientRut ?? '', address: r.address, commune: r.commune, region: r.region, date: r.lastSaved || r.date || '' })),
    // Las cotizaciones vienen de la base de datos sin validar: una antigua o incompleta no debe romper la app.
    ...quotes
      .filter(q => q.data?.client?.name?.trim())
      .map(q => ({
        name: q.data.client.name,
        rut: q.data.client.rut ?? '',
        contact: q.data.client.contact ?? '',
        email: q.data.client.email ?? '',
        phone: q.data.client.phone ?? '',
        address: q.data.client.address ?? '',
        date: q.updatedAt || q.data.date || '',
      })),
  ];
  // Del más reciente al más antiguo: el primer valor no vacío de cada campo es el vigente.
  entries.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const map = new Map<string, ClientRecord>();
  // Un mismo cliente puede aparecer primero sin RUT y después con RUT: se une por nombre.
  const keyByName = new Map<string, string>();
  for (const e of entries) {
    const nameKey = normalizeName(e.name);
    const known = keyByName.get(nameKey);
    let key: string;
    if (!isValidRut(e.rut)) key = known ?? keyOf(e.name, e.rut);
    else if (known && !map.get(known)?.rut) key = known; // el registro más reciente no tenía RUT: se le agrega este
    else key = keyOf(e.name, e.rut);
    if (!known) keyByName.set(nameKey, key);
    const current = map.get(key);
    if (!current) {
      map.set(key, {
        key,
        name: e.name.trim(),
        rut: e.rut?.trim() ?? '',
        contact: e.contact ?? '',
        email: e.email ?? '',
        phone: e.phone ?? '',
        address: e.address ?? '',
        commune: e.commune ?? '',
        region: e.region ?? '',
        lastUsed: e.date,
        uses: 1,
      });
      continue;
    }
    current.uses += 1;
    // Solo se completan los campos vacíos con datos más antiguos.
    (['rut', 'contact', 'email', 'phone', 'address', 'commune', 'region'] as const).forEach(field => {
      if (!current[field] && e[field]) current[field] = String(e[field]).trim();
    });
  }
  return [...map.values()].sort((a, b) => b.lastUsed.localeCompare(a.lastUsed));
}

/** Busca por nombre (sin tildes ni mayúsculas) o por dígitos del RUT. */
export function searchClients(directory: ClientRecord[], query: string, limit = 5): ClientRecord[] {
  const q = query.trim();
  if (q.length < 2) return [];
  const digits = cleanRut(q);
  const name = normalizeName(q);
  return directory
    .filter(c => normalizeName(c.name).includes(name) || (digits.length >= 3 && cleanRut(c.rut).startsWith(digits)))
    .slice(0, limit);
}

/** True si el cliente sugerido ya está completo en el formulario (no vale la pena sugerirlo). */
export function isSameClient(c: ClientRecord, name: string, rut: string): boolean {
  return normalizeName(c.name) === normalizeName(name) && (!c.rut || cleanRut(c.rut) === cleanRut(rut));
}
