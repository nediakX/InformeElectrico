import { supabase } from './supabase';
import { Instrument, LicenseClass, UserProfile } from '../types';

export interface CompanyData {
  name: string;
  rut: string;
  address: string;
  website: string;
  logoUrl: string;
  signatureUrl: string;
}

export interface FullProfile {
  user: UserProfile;
  company: CompanyData;
}

interface ProfileRow {
  id: string;
  name: string;
  rut: string;
  license_class: LicenseClass;
  email: string | null;
  phone: string;
  company: string;
  company_rut: string;
  company_address: string;
  company_website: string;
  logo_url: string | null;
  signature_url: string | null;
}

function rowToProfile(row: ProfileRow): FullProfile {
  return {
    user: {
      id: row.id,
      name: row.name ?? '',
      rut: row.rut ?? '',
      licenseClass: (row.license_class ?? 'D') as LicenseClass,
      company: row.company ?? '',
      email: row.email ?? '',
      phone: row.phone ?? '',
    },
    company: {
      name: row.company ?? '',
      rut: row.company_rut ?? '',
      address: row.company_address ?? '',
      website: row.company_website ?? '',
      logoUrl: row.logo_url ?? '',
      signatureUrl: row.signature_url ?? '',
    },
  };
}

/** Traduce los errores de Supabase a mensajes en español para la UI. */
export function authErrorMessage(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if (m.includes('email not confirmed')) return 'Debes confirmar tu correo antes de ingresar.';
  if (m.includes('user already registered')) return 'Ya existe una cuenta con este correo.';
  if (m.includes('password should be at least')) return 'La contraseña es demasiado corta.';
  if (m.includes('weak') || m.includes('pwned') || m.includes('known to be')) return 'Esa contraseña es débil o apareció en filtraciones conocidas. Elige otra.';
  if (m.includes('should be different')) return 'La nueva contraseña debe ser distinta a la actual.';
  if (m.includes('session') && (m.includes('missing') || m.includes('expired'))) return 'Tu sesión expiró. Vuelve a abrir el enlace o inicia sesión otra vez.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'No hay conexión con el servidor. Revisa tu internet.';
  if (m.includes('unable to validate email')) return 'El correo no tiene un formato válido.';
  if (m.includes('email rate limit')) return 'Se alcanzó el límite de correos de confirmación por ahora. Espera unos 30-60 minutos e inténtalo de nuevo.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Demasiados intentos. Espera un momento y vuelve a intentar.';
  return message;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(authErrorMessage(error.message));
  return data;
}

export async function signUp(params: {
  email: string;
  password: string;
  name: string;
  rut: string;
  licenseClass: LicenseClass;
}) {
  const { data, error } = await supabase.auth.signUp({
    email: params.email.trim(),
    password: params.password,
    options: {
      // Sin esto, Supabase redirige al "Site URL" configurado en el dashboard
      // (que puede apuntar a otro lado). Con esto, el link del correo siempre
      // vuelve a la página desde la que se registró la persona.
      emailRedirectTo: `${window.location.origin}/`,
      data: {
        name: params.name,
        rut: params.rut,
        license_class: params.licenseClass,
      },
    },
  });
  if (error) throw new Error(authErrorMessage(error.message));
  // Si el proyecto tiene confirmación de correo activada, session viene null.
  return { needsEmailConfirmation: !data.session, user: data.user };
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(authErrorMessage(error.message));
}

export async function resetPassword(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/`,
  });
  if (error) throw new Error(authErrorMessage(error.message));
}

/**
 * Recuperación 100% dentro de la app: valida el código de 6 dígitos que llegó
 * al correo (crea la sesión) y enseguida guarda la contraseña nueva.
 */
export async function resetPasswordWithCode(email: string, code: string, newPassword: string) {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim(),
    token: code.trim(),
    type: 'recovery',
  });
  if (error) {
    const m = error.message.toLowerCase();
    if (m.includes('expired') || m.includes('invalid')) {
      throw new Error('El código es incorrecto o ya venció. Pide uno nuevo.');
    }
    throw new Error(authErrorMessage(error.message));
  }
  await updatePassword(newPassword);
}

/** Iniciales para el avatar; si aún no hay nombre, usa la primera letra del correo. */
export function getInitials(name: string, email = ''): string {
  const fromName = name.trim().split(/\s+/).filter(Boolean).map(n => n[0]).join('').slice(0, 1);
  return (fromName || email.trim()[0] || '?').toUpperCase();
}

export async function updatePassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(authErrorMessage(error.message));
}

/** Cambio de contraseña desde Mi Perfil: reverifica la contraseña actual antes de aplicar la nueva. */
export async function changePassword(email: string, currentPassword: string, newPassword: string): Promise<void> {
  const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
  if (verifyError) throw new Error('La contraseña actual no es correcta.');
  await updatePassword(newPassword);
}

/** Perfil del usuario autenticado. Lo crea si el trigger no alcanzó a hacerlo. */
export async function fetchProfile(userId: string, email?: string): Promise<FullProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    const { data: created, error: insertError } = await supabase
      .from('profiles')
      .insert({ id: userId, email: email ?? '' })
      .select('*')
      .single();
    if (insertError) throw insertError;
    return rowToProfile(created as ProfileRow);
  }

  return rowToProfile(data as ProfileRow);
}

export async function saveProfile(userId: string, user: UserProfile, company: CompanyData) {
  const { error } = await supabase
    .from('profiles')
    .update({
      name: user.name,
      rut: user.rut,
      license_class: user.licenseClass,
      phone: user.phone,
      company: company.name,
      company_rut: company.rut,
      company_address: company.address,
      company_website: company.website,
      logo_url: company.logoUrl || null,
      signature_url: company.signatureUrl || null,
    })
    .eq('id', userId);
  if (error) throw error;
}

// ---------------- Instrumentos ----------------

interface InstrumentRow {
  id: string;
  name: string;
  model: string;
  selected: boolean;
  calibration_date: string | null;
  serial_number?: string | null;
}

// `serial_number` llega con la migración 20261001_mejoras.sql; sin ella se omite.
let serialColumnAvailable = true;

const rowToInstrument = (r: InstrumentRow): Instrument => ({
  id: r.id,
  name: r.name,
  model: r.model ?? '',
  selected: r.selected,
  calibrationDate: r.calibration_date ?? '',
  serialNumber: r.serial_number ?? '',
});

function instrumentColumns(inst: Partial<Instrument>): Record<string, unknown> {
  return {
    ...(inst.name !== undefined && { name: inst.name }),
    ...(inst.model !== undefined && { model: inst.model }),
    ...(inst.selected !== undefined && { selected: inst.selected }),
    ...(inst.calibrationDate !== undefined && { calibration_date: inst.calibrationDate || null }),
    ...(serialColumnAvailable && inst.serialNumber !== undefined && { serial_number: inst.serialNumber || null }),
  };
}

async function withSerialFallback<T>(run: () => PromiseLike<{ data: T; error: { code?: string; message: string } | null }>): Promise<T> {
  let { data, error } = await run();
  if (error && serialColumnAvailable && /serial_number/.test(error.message)) {
    serialColumnAvailable = false;
    ({ data, error } = await run());
  }
  if (error) throw error;
  return data;
}

export async function fetchInstruments(): Promise<Instrument[]> {
  const { data, error } = await supabase
    .from('instruments')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as InstrumentRow[]).map(rowToInstrument);
}

export async function createInstrument(userId: string, inst: Omit<Instrument, 'id'>): Promise<Instrument> {
  const data = await withSerialFallback(() => supabase
    .from('instruments')
    .insert({ user_id: userId, ...instrumentColumns(inst) })
    .select('*')
    .single());
  return rowToInstrument(data as InstrumentRow);
}

export async function updateInstrument(id: string, patch: Partial<Instrument>) {
  await withSerialFallback(() => supabase.from('instruments').update(instrumentColumns(patch)).eq('id', id));
}

export async function deleteInstrument(id: string) {
  const { error } = await supabase.from('instruments').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Sincroniza la lista editada en "Mi perfil" con la tabla: crea los nuevos
 * (ids locales "custom-…"), actualiza los existentes y borra los quitados.
 */
export async function syncInstruments(userId: string, edited: Instrument[], original: Instrument[]): Promise<Instrument[]> {
  const editedIds = new Set(edited.map(i => i.id));
  await Promise.all(original.filter(i => !editedIds.has(i.id)).map(i => deleteInstrument(i.id)));
  const result: Instrument[] = [];
  for (const inst of edited) {
    if (inst.id.startsWith('custom-')) {
      const { id: _id, ...rest } = inst;
      result.push(await createInstrument(userId, rest));
    } else {
      const before = original.find(o => o.id === inst.id);
      if (!before || JSON.stringify(before) !== JSON.stringify(inst)) await updateInstrument(inst.id, inst);
      result.push(inst);
    }
  }
  return result;
}

/** Cierra la sesión en todos los dispositivos (revoca los refresh tokens). */
export async function signOutEverywhere() {
  const { error } = await supabase.auth.signOut({ scope: 'global' });
  if (error) throw new Error(authErrorMessage(error.message));
}

export async function deleteAccount(email: string, password: string): Promise<void> {
  const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password });
  if (verifyError) throw new Error('La contraseña no es correcta.');

  const { error } = await supabase.rpc('delete_user');
  if (error) throw new Error('La eliminación segura de la cuenta no está configurada en Supabase (falta aplicar la migración con la función delete_user).');
}