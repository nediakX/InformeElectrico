import { useRef, useState } from 'react';
import { persistImage } from '../../lib/storage';

export default function UploadZone({ userId, folder, url, onUpload, onClear, label, hint }: { userId: string; folder: string; url: string; onUpload: (url: string) => void; onClear: () => void; label: string; hint: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handle = async (file: File | null | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const { url: saved } = await persistImage(userId, file, folder);
      onUpload(saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (url) {
    return (
      <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-video">
        <img src={url} alt={label} className="w-full h-full object-contain bg-slate-50" />
        <button type="button" onClick={onClear} aria-label="Quitar imagen" className="absolute top-2 right-2 w-7 h-7 bg-danger/90 text-white rounded-full flex items-center justify-center hover:bg-danger">✕</button>
      </div>
    );
  }
  return (
    <div
      tabIndex={0}
      role="button"
      onPaste={e => { const image = Array.from(e.clipboardData.items).find(item => item.type.startsWith('image/'))?.getAsFile(); if (image) { e.preventDefault(); void handle(image); } }}
      onClick={() => inputRef.current?.click()}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); void handle(e.dataTransfer.files[0]); }}
      className="aspect-video border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-primary-surface/20 transition-all focus:outline-none focus:ring-2 focus:ring-primary/20"
    >
      <svg className="w-8 h-8 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
      <div className="text-center">
        <p className="text-sm font-semibold text-slate-500">{busy ? 'Subiendo…' : label}</p>
        <p className="text-xs text-slate-400 mt-0.5">{hint} · arrastra, pega o toca</p>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={e => { void handle(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
