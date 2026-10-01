/**
 * Traduce errores técnicos frecuentes a mensajes que la persona puede resolver.
 * El caso típico: la pestaña quedó abierta desde antes de un despliegue y pide
 * un archivo de exportación que ya no existe (main.tsx intenta recargar sola).
 */
export function friendlyError(error: unknown, fallback = 'Ocurrió un error inesperado.'): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message)) {
    return 'Hay una versión nueva de la app. Recarga la página (Ctrl+F5); tus borradores se mantienen.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.';
  }
  return message || fallback;
}
