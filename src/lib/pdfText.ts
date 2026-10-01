import type { jsPDF } from 'jspdf';

/**
 * Las fuentes estándar de jsPDF (Helvetica) solo cubren WinAnsi: símbolos como
 * Ω, Δ, ≤, ≥ o √ salen como caracteres basura. Se reemplazan por equivalentes
 * legibles antes de escribir o medir texto.
 */
const REPLACEMENTS: [RegExp, string][] = [
  [/MΩ/g, 'MOhm'],
  [/mΩ/g, 'mOhm'],
  [/Ω/g, 'Ohm'],
  [/IΔn/g, 'IDn'],
  [/ΔV/g, 'Caída V'],
  [/Δ/g, 'D'],
  [/≤/g, '<='],
  [/≥/g, '>='],
  [/≈/g, '~'],
  [/√3/g, 'raíz(3)'],
  [/√/g, 'raíz'],
  [/φ/g, 'fi'],
  [/[‐-‒]/g, '-'],
  [/[‘’]/g, "'"],
  [/[“”]/g, '"'],
  [/ /g, ' '],
];

export function pdfSafe(text: string): string {
  return REPLACEMENTS.reduce((acc, [pattern, value]) => acc.replace(pattern, value), text);
}

/** Aplica pdfSafe a todo lo que se escriba o mida con este documento. */
export function makePdfUnicodeSafe(pdf: jsPDF): jsPDF {
  const originalText = pdf.text.bind(pdf);
  const originalSplit = pdf.splitTextToSize.bind(pdf);
  const originalWidth = pdf.getTextWidth.bind(pdf);
  const clean = (value: string | string[]) => (Array.isArray(value) ? value.map(pdfSafe) : pdfSafe(value));
  pdf.text = ((text: string | string[], ...rest: unknown[]) => (originalText as (...args: unknown[]) => jsPDF)(clean(text), ...rest)) as typeof pdf.text;
  pdf.splitTextToSize = ((text: string, ...rest: unknown[]) => (originalSplit as (...args: unknown[]) => string[])(pdfSafe(text), ...rest)) as typeof pdf.splitTextToSize;
  pdf.getTextWidth = ((text: string) => originalWidth(pdfSafe(text))) as typeof pdf.getTextWidth;
  return pdf;
}
