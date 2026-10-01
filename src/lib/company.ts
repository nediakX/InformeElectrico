import { CompanyData } from './auth';
import { UserProfile } from '../types';

/**
 * Datos de CM Ingenierías Corporativas SpA usados como respaldo cuando el
 * perfil todavía no tiene cargados los datos de empresa. Lo que el usuario
 * complete en "Mi perfil → Empresa" siempre tiene prioridad.
 */
export const DEFAULT_COMPANY = {
  name: 'CM Ingenierías Corporativas SpA',
  shortName: 'CM Ingenierías',
  rut: '77.716.692-1',
  giro: 'Ingeniería y construcción',
  address: 'Juan Antonio Ríos N° 914, Dpto. 116, Coquimbo',
  phone: '+56 9 4431 0059',
};

export interface Issuer {
  companyName: string;
  companyRut: string;
  companyAddress: string;
  website: string;
  giro: string;
  logoUrl: string;
  signatureUrl: string;
  personName: string;
  personRut: string;
  licenseClass: string;
  phone: string;
  email: string;
}

export function buildIssuer(user: UserProfile | null, company: CompanyData | null): Issuer {
  return {
    companyName: company?.name || user?.company || DEFAULT_COMPANY.name,
    companyRut: company?.rut || DEFAULT_COMPANY.rut,
    companyAddress: company?.address || DEFAULT_COMPANY.address,
    website: company?.website || '',
    giro: DEFAULT_COMPANY.giro,
    logoUrl: company?.logoUrl || '',
    signatureUrl: company?.signatureUrl || '',
    personName: user?.name || '',
    personRut: user?.rut || '',
    licenseClass: user?.licenseClass || '',
    phone: user?.phone || DEFAULT_COMPANY.phone,
    email: user?.email || '',
  };
}

/** Descarga una imagen (logo, firma, foto) como bytes + data URL. Devuelve null si falla. */
export async function loadImage(url: string): Promise<{ data: Uint8Array; dataUrl: string; type: 'png' | 'jpg'; width: number; height: number } | null> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    let blob = await response.blob();
    // jsPDF y docx solo aceptan PNG/JPEG: otros formatos (webp, gif) se convierten a PNG.
    if (!/png|jpe?g/.test(blob.type)) blob = await toPng(blob);
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const size = await new Promise<{ width: number; height: number }>(resolve => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || 4, height: img.naturalHeight || 3 });
      img.onerror = () => resolve({ width: 4, height: 3 });
      img.src = dataUrl;
    });
    return { data: new Uint8Array(await blob.arrayBuffer()), dataUrl, type: blob.type.includes('png') ? 'png' : 'jpg', ...size };
  } catch {
    return null;
  }
}

async function toPng(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo convertir la imagen'))), 'image/png'));
}

/** Ajusta una imagen dentro de un rectángulo conservando su proporción. */
export function fitInside(width: number, height: number, maxW: number, maxH: number): { width: number; height: number } {
  const ratio = Math.min(maxW / width, maxH / height);
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}
