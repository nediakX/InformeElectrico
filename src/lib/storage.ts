import { supabase } from './supabase';

const BUCKET = 'report-photos';

/**
 * Sube un archivo al bucket y devuelve la URL pública.
 * Se guarda en <userId>/<carpeta>/<timestamp>-<nombre> para que las
 * políticas de Storage permitan escribir solo en la carpeta propia.
 */
export async function uploadImage(userId: string, file: File, folder = 'fotos'): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const path = `${userId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || 'image/jpeg',
  });
  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Borra una imagen a partir de su URL pública. */
export async function deleteImage(publicUrl: string): Promise<void> {
  const marker = `/${BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return;
  const path = publicUrl.slice(idx + marker.length);
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}