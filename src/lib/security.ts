import { useEffect, useRef } from 'react';

// ─── RUT chileno ────────────────────────────────────────────────────────────

export function cleanRut(rut: string | null | undefined): string {
  return String(rut ?? '').replace(/[^0-9kK]/g, '').toUpperCase();
}

function rutVerifier(body: string): string {
  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const dv = 11 - (sum % 11);
  return dv === 11 ? '0' : dv === 10 ? 'K' : String(dv);
}

/** Valida el dígito verificador (módulo 11). */
export function isValidRut(rut: string | null | undefined): boolean {
  const clean = cleanRut(rut);
  if (clean.length < 2) return false;
  const body = clean.slice(0, -1);
  if (!/^\d{6,8}$/.test(body)) return false;
  return rutVerifier(body) === clean.slice(-1);
}

/** Formatea como 12.345.678-9 (si el texto parece un RUT). */
export function formatRut(rut: string): string {
  const clean = cleanRut(rut);
  if (clean.length < 2) return rut;
  const body = clean.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${body}-${clean.slice(-1)}`;
}

// ─── Contraseñas ────────────────────────────────────────────────────────────

export interface PasswordCheck {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  issues: string[];
  acceptable: boolean;
}

const COMMON_PASSWORDS = ['12345678', 'password', 'contraseña', 'qwerty123', '123456789', 'infoelec', 'admin123', '11111111'];

export function checkPassword(password: string, context: string[] = []): PasswordCheck {
  const issues: string[] = [];
  if (password.length < 10) issues.push('Usa al menos 10 caracteres');
  if (!/[a-zñ]/.test(password) || !/[A-ZÑ]/.test(password)) issues.push('Combina mayúsculas y minúsculas');
  if (!/\d/.test(password)) issues.push('Incluye al menos un número');
  if (!/[^A-Za-z0-9ñÑ]/.test(password)) issues.push('Agrega un símbolo (ej. ! # $ %)');
  const lower = password.toLowerCase();
  const personal = context.map(c => c.toLowerCase().split('@')[0]).filter(c => c.length >= 4);
  if (COMMON_PASSWORDS.includes(lower) || personal.some(c => lower.includes(c))) issues.push('Evita contraseñas comunes o tu nombre/correo');

  const score = Math.max(0, Math.min(4, 4 - issues.length + (password.length >= 14 ? 1 : 0))) as PasswordCheck['score'];
  const labels = ['Muy débil', 'Débil', 'Aceptable', 'Buena', 'Excelente'];
  const acceptable = password.length >= 10 && issues.length <= 1 && !issues.includes('Evita contraseñas comunes o tu nombre/correo');
  return { score, label: labels[score], issues, acceptable };
}

// ─── Límite de intentos de inicio de sesión ─────────────────────────────────
// Complementa el rate-limit de Supabase: tras varios fallos seguidos en este
// dispositivo se bloquea el formulario con espera creciente.

const THROTTLE_KEY = 'infoelec-login-throttle';
const FREE_ATTEMPTS = 4;

interface ThrottleState { failures: number; lockedUntil: number }

function readThrottle(): ThrottleState {
  try {
    return { failures: 0, lockedUntil: 0, ...JSON.parse(localStorage.getItem(THROTTLE_KEY) || '{}') };
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

function writeThrottle(state: ThrottleState) {
  try { localStorage.setItem(THROTTLE_KEY, JSON.stringify(state)); } catch { /* sin storage */ }
}

/** Milisegundos que faltan para poder reintentar (0 si no hay bloqueo). */
export function loginLockRemaining(): number {
  return Math.max(0, readThrottle().lockedUntil - Date.now());
}

export function registerLoginFailure(): number {
  const state = readThrottle();
  const failures = state.failures + 1;
  const extra = failures - FREE_ATTEMPTS;
  const lockMs = extra > 0 ? Math.min(15 * 60_000, 30_000 * 2 ** (extra - 1)) : 0;
  writeThrottle({ failures, lockedUntil: lockMs ? Date.now() + lockMs : 0 });
  return lockMs;
}

export function resetLoginFailures() {
  try { localStorage.removeItem(THROTTLE_KEY); } catch { /* sin storage */ }
}

// ─── Cierre de sesión por inactividad ───────────────────────────────────────

/**
 * Llama a `onIdle` tras `timeoutMs` sin interacción, y a `onWarn` un minuto antes.
 * Pensado para tablets y notebooks compartidos en terreno.
 */
export function useIdleTimeout(enabled: boolean, timeoutMs: number, onIdle: () => void, onWarn?: () => void) {
  const idleRef = useRef(onIdle);
  const warnRef = useRef(onWarn);
  idleRef.current = onIdle;
  warnRef.current = onWarn;

  useEffect(() => {
    if (!enabled) return;
    // Se guarda la hora de la última actividad y se revisa periódicamente: los
    // temporizadores largos se congelan en pestañas en segundo plano o con el
    // celular bloqueado, así que al volver se compara contra el reloj real.
    let lastActivity = Date.now();
    let warned = false;
    let fired = false;

    const check = () => {
      if (fired) return;
      const idle = Date.now() - lastActivity;
      if (idle >= timeoutMs) {
        fired = true;
        idleRef.current();
      } else if (!warned && timeoutMs > 60_000 && idle >= timeoutMs - 60_000) {
        warned = true;
        warnRef.current?.();
      }
    };
    const activity = () => {
      lastActivity = Date.now();
      warned = false;
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };

    const events = ['mousemove', 'keydown', 'pointerdown', 'scroll', 'touchstart'];
    events.forEach(e => window.addEventListener(e, activity, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(check, 15_000);
    return () => {
      clearInterval(timer);
      events.forEach(e => window.removeEventListener(e, activity));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, timeoutMs]);
}

/** Borra los borradores locales (pueden contener datos de clientes) al cerrar sesión. */
export function clearLocalDrafts() {
  try {
    Object.keys(localStorage)
      .filter(key => key.startsWith('infoelec-wizard-') || key.startsWith('infoelec-quote-'))
      .forEach(key => localStorage.removeItem(key));
  } catch {
    // sin storage
  }
}
