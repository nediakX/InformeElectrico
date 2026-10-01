import { uid } from './uid';
import { supabase } from './supabase';

const BUCKET = 'report-photos';
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'];
const MAX_INPUT_BYTES = 25 * 1024 * 1024;

/**
 * Reduce la imagen a un tamaño razonable para informes (lado mayor `maxSide`)
 * y la recodifica como JPEG. Las fotos de celular (5–12 MB) quedan en ~200–400 KB,
 * lo que acelera la subida en terreno y la generación del Word/PDF.
 * Los PNG pequeños (logos, firmas con transparencia) se conservan tal cual.
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  if (file.type === 'image/png' && file.size < 600 * 1024) return file;
  if (file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    // Formatos que el navegador no puede decodificar (ej. HEIC en Chrome): se sube el original.
    return file;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function validateImageFile(file: File): string | null {
  if (file.type && !ALLOWED_TYPES.includes(file.type)) return 'Formato no permitido. Usa JPG, PNG o WebP.';
  if (file.size > MAX_INPUT_BYTES) return 'La imagen supera 25 MB.';
  return null;
}

/**
 * Sube un archivo al bucket y devuelve la URL pública.
 * Se guarda en <userId>/<carpeta>/<timestamp>-<aleatorio>.<ext> para que las
 * políticas de Storage permitan escribir solo en la carpeta propia.
 */
export async function uploadImage(userId: string, file: File, folder = 'fotos'): Promise<string> {
  const invalid = validateImageFile(file);
  if (invalid) throw new Error(invalid);
  const body = await compressImage(file);
  const ext = body.type === 'image/jpeg' ? 'jpg' : (file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg');
  const path = `${userId}/${folder}/${Date.now()}-${uid().slice(0, 8)}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
    cacheControl: '31536000',
    upsert: false,
    contentType: body.type || 'image/jpeg',
  });
  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Igual que uploadImage, pero si no hay conexión o Storage falla, devuelve la
 * imagen comprimida como data URL para no perderla. `uploaded` indica si quedó en la nube.
 */
export async function persistImage(userId: string | undefined, file: File, folder = 'fotos'): Promise<{ url: string; uploaded: boolean }> {
  const invalid = validateImageFile(file);
  if (invalid) throw new Error(invalid);
  if (userId && navigator.onLine) {
    try {
      return { url: await uploadImage(userId, file, folder), uploaded: true };
    } catch (error) {
      console.warn('[InfoElec] No se pudo subir la imagen, se guarda localmente:', error);
    }
  }
  const small = await compressImage(file, 1280, 0.75);
  return { url: await blobToDataUrl(small), uploaded: false };
}

/** Borra una imagen a partir de su URL pública. Ignora data URLs y URLs ajenas. */
export async function deleteImage(publicUrl: string): Promise<void> {
  const marker = `/${BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return;
  const path = publicUrl.slice(idx + marker.length);
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}
