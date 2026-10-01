/** Evento con el que la navegación avisa al paso 1 de un campo obligatorio vacío. */
export const FIELD_ERROR_EVENT = 'infoelec-field-error';

export function alertField(message: string) {
  const el = document.querySelector<HTMLInputElement>('[data-required="true"]');
  el?.focus();
  el?.setAttribute('aria-invalid', 'true');
  window.dispatchEvent(new CustomEvent(FIELD_ERROR_EVENT, { detail: message }));
}

export function calibrationStatus(date: string): 'ok' | 'soon' | 'expired' | 'none' {
  if (!date) return 'none';
  const age = Date.now() - new Date(date).getTime();
  const year = 365 * 24 * 3600 * 1000;
  return age > year ? 'expired' : age > year * 0.75 ? 'soon' : 'ok';
}

/** Normaliza "RIC N°02, 7.2" → "RIC N°2" para sumarlo a la normativa. */
export function ricFromNorm(norm?: string): string | null {
  const match = /RIC\s*N°?\s*0?(\d{1,2})/i.exec(norm ?? '');
  return match ? `RIC N°${Number(match[1])}` : null;
}
