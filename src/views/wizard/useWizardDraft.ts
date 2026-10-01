import { useCallback, useEffect, useRef, useState } from 'react';
import { WizardData } from '../../types';
import { SaveState } from '../../components/SharedComponents';

interface Options {
  storageKey: string | null;
  data: WizardData;
  step: number;
  onSaveDraft: (data: WizardData, step: number) => Promise<boolean>;
}

/** Copia local inmediata + autoguardado en la nube con reintentos y manejo de conexión. */
export default function useWizardDraft({ storageKey, data, step, onSaveDraft }: Options) {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const savedAtRef = useRef<number>(Date.now());
  const [elapsedLabel, setElapsedLabel] = useState('hace un momento');
  const dirtyRef = useRef(false);
  const latest = useRef({ data, step });
  latest.current = { data, step };

  // Copia local inmediata (sirve sin conexión).
  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ data, step, savedAt: Date.now() }));
    } catch {
      // Cuota llena (por ejemplo, muchas fotos guardadas localmente): queda el guardado en la nube.
    }
  }, [data, step, storageKey]);

  const saveNow = useCallback(async () => {
    if (!navigator.onLine) { setSaveState('offline'); return; }
    setSaveState('saving');
    dirtyRef.current = false;
    const ok = await onSaveDraft(latest.current.data, latest.current.step);
    setSaveState(ok ? 'saved' : 'error');
    if (ok) { savedAtRef.current = Date.now(); setElapsedLabel('hace un momento'); }
    else dirtyRef.current = true;
  }, [onSaveDraft]);

  // Autoguardado en la nube 2,5 s después del último cambio.
  // Se compara contra el último estado guardado (no basta con "primer render":
  // en StrictMode los efectos corren dos veces y se crearía un borrador vacío).
  const lastSavedJson = useRef(JSON.stringify(data));
  useEffect(() => {
    const json = JSON.stringify(data);
    if (json === lastSavedJson.current) return;
    lastSavedJson.current = json;
    dirtyRef.current = true;
    const timer = setTimeout(() => void saveNow(), 2500);
    return () => clearTimeout(timer);
  }, [data, saveNow]);

  useEffect(() => {
    const tick = setInterval(() => {
      const secs = Math.floor((Date.now() - savedAtRef.current) / 1000);
      setElapsedLabel(secs < 10 ? 'hace un momento' : secs < 60 ? `hace ${secs} s` : `hace ${Math.floor(secs / 60)} min`);
      if (dirtyRef.current && navigator.onLine) void saveNow(); // reintento tras error
    }, 15000);
    const handleOnline = () => { setIsOffline(false); void saveNow(); };
    const handleOffline = () => { setIsOffline(true); setSaveState('offline'); };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => { if (dirtyRef.current) e.preventDefault(); };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      clearInterval(tick);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [saveNow]);

  return { isOffline, saveState, elapsedLabel, saveNow, dirtyRef };
}
