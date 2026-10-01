import { useCallback, useEffect, useRef, useState } from 'react';
import { uid } from '../../../lib/uid';
import { PhotoItem, WizardData } from '../../../types';
import { PhotoCard } from '../../../components/SharedComponents';
import { persistImage } from '../../../lib/storage';
import { PHOTO_CAPTIONS } from '../constants';
import { Update } from '../types';
import { SectionHeader } from '../ui';

export default function StepPhotos({ data, update, userId }: { data: WizardData; update: Update; userId: string }) {
  const [cols, setCols] = useState<1 | 2 | 4>(2);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const photosRef = useRef(data.photos);
  photosRef.current = data.photos;

  const addPhotos = useCallback(async (files: File[]) => {
    setError('');
    setUploading(n => n + files.length);
    for (const file of files) {
      try {
        const { url } = await persistImage(userId, file, 'fotos');
        const current = photosRef.current;
        const photo: PhotoItem = { id: `ph-${uid().slice(0, 8)}`, url, caption: '', order: current.length };
        photosRef.current = [...current, photo];
        update({ photos: photosRef.current });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setUploading(n => n - 1);
      }
    }
  }, [update, userId]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const images = Array.from(event.clipboardData?.items ?? []).filter(item => item.type.startsWith('image/')).map(item => item.getAsFile()).filter((file): file is File => Boolean(file));
      if (!images.length) return;
      event.preventDefault();
      void addPhotos(images);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addPhotos]);

  const reorder = (photos: PhotoItem[]) => update({ photos: photos.map((p, i) => ({ ...p, order: i })) });
  const move = (id: string, delta: number) => {
    const idx = data.photos.findIndex(p => p.id === id);
    const target = idx + delta;
    if (target < 0 || target >= data.photos.length) return;
    const next = [...data.photos];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    reorder(next);
  };
  const setCover = (id: string) => {
    const photo = data.photos.find(p => p.id === id);
    if (photo) reorder([photo, ...data.photos.filter(p => p.id !== id)]);
  };
  const uncaptioned = data.photos.filter(p => !p.caption).length;

  return (
    <div className="space-y-5">
      <SectionHeader icon="📷" title="Informe fotográfico" subtitle="La primera foto se usa como portada del informe" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-xs text-slate-500 font-medium">{data.photos.length} foto(s)</p>
          {data.photos.length > 0 && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${uncaptioned ? 'bg-warning-surface text-warning border-warning/20' : 'bg-success-surface text-success border-success/20'}`}>
              {data.photos.length - uncaptioned}/{data.photos.length} con rótulo
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5" role="group" aria-label="Columnas">
          {([1, 2, 4] as const).map(c => (
            <button key={c} type="button" onClick={() => setCols(c)} aria-pressed={cols === c} className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-all ${cols === c ? 'bg-primary text-white shadow-sm' : 'text-slate-400 hover:text-primary'}`}>{c}×</button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-danger-surface px-3 py-2 text-xs text-danger">{error}</p>}

      <div className={`grid gap-3 ${cols === 1 ? 'grid-cols-1' : cols === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
        {data.photos.map((photo, i) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            index={i}
            total={data.photos.length}
            isCover={i === 0}
            onAdd={files => void addPhotos(files)}
            onCaptionChange={(id, caption) => update({ photos: data.photos.map(p => (p.id === id ? { ...p, caption } : p)) })}
            onRemove={id => reorder(data.photos.filter(p => p.id !== id))}
            onMove={move}
            onSetCover={setCover}
            captionSuggestions={PHOTO_CAPTIONS}
          />
        ))}
        <PhotoCard index={data.photos.length} onAdd={files => void addPhotos(files)} onCaptionChange={() => {}} onRemove={() => {}} uploading={uploading > 0} />
      </div>

      <div className="bg-accent/10 border border-accent/20 rounded-xl p-4">
        <p className="text-xs font-semibold text-accent-dark mb-0.5">Rótulos en mayúsculas</p>
        <p className="text-xs text-slate-600 leading-relaxed">Escribe o elige uno sugerido. Ej: "TABLERO DE HABITACIONES / CAMBIO DE ALIMENTADORES". Las fotos se comprimen automáticamente antes de subirlas.</p>
      </div>
    </div>
  );
}
