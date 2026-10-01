import { useEffect, useRef, useState } from 'react';
import { SignatureData } from '../types';
import { persistImage } from '../lib/storage';
import { formatRut, isValidRut } from '../lib/security';

interface Props {
  userId: string;
  /** Texto que explica qué está firmando el cliente. */
  statement: string;
  value?: SignatureData;
  defaultName?: string;
  defaultRut?: string;
  onChange: (signature: SignatureData | undefined) => void;
}

/**
 * Firma manuscrita del cliente con el dedo o el mouse. La imagen se sube a
 * Storage (carpeta "firmas" del usuario) y se guarda con nombre, RUT y fecha.
 */
export default function SignatureCapture({ userId, statement, value, defaultName = '', defaultRut = '', onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [name, setName] = useState(defaultName);
  const [rut, setRut] = useState(defaultRut);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(!value);

  // Ajusta la resolución del lienzo al tamaño real en pantalla (nítido en celulares).
  useEffect(() => {
    if (!editing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0B1F3A';
    setHasInk(false);
  }, [editing]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    setHasInk(true);
  };
  const end = () => { drawing.current = false; last.current = null; };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  };

  const save = async () => {
    setError('');
    if (!name.trim()) { setError('Escribe el nombre de quien firma.'); return; }
    if (rut.trim() && !isValidRut(rut)) { setError('El RUT de quien firma no es válido.'); return; }
    if (!hasInk) { setError('Falta la firma en el recuadro.'); return; }
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('No se pudo leer la firma.');
      const file = new File([blob], 'firma.png', { type: 'image/png' });
      const { url } = await persistImage(userId, file, 'firmas');
      onChange({ imageUrl: url, name: name.trim(), rut: rut.trim() ? formatRut(rut) : undefined, signedAt: new Date().toISOString() });
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (value && !editing) {
    return (
      <div className="rounded-xl border border-success/30 bg-success-surface/40 p-4">
        <div className="flex flex-wrap items-start gap-4">
          <img src={value.imageUrl} alt={`Firma de ${value.name}`} className="h-20 w-48 rounded-lg border border-slate-200 bg-white object-contain" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-bold text-slate-800">✓ Firmado por {value.name}</p>
            {value.rut && <p className="text-xs text-slate-500">RUT {value.rut}</p>}
            <p className="text-xs text-slate-500">{new Date(value.signedAt).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' })}</p>
            <p className="mt-1 text-xs text-slate-400">La firma se agrega al PDF y al Word.</p>
          </div>
        </div>
        <div className="mt-3 flex gap-3 text-xs font-semibold">
          <button type="button" onClick={() => setEditing(true)} className="text-primary hover:underline">Volver a firmar</button>
          <button type="button" onClick={() => { if (window.confirm('¿Quitar la firma del cliente?')) { onChange(undefined); setEditing(true); } }} className="text-slate-400 hover:text-danger">Quitar firma</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">{statement}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Nombre de quien firma
          <input value={name} onChange={e => setName(e.target.value)} maxLength={120} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm normal-case tracking-normal outline-none focus:border-primary/50" />
        </label>
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          RUT (opcional)
          <input value={rut} onChange={e => setRut(e.target.value)} onBlur={() => rut && setRut(formatRut(rut))} maxLength={12} placeholder="12.345.678-5" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm normal-case tracking-normal outline-none focus:border-primary/50" />
        </label>
      </div>
      <div>
        <div className="relative">
          <canvas
            ref={canvasRef}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onPointerLeave={end}
            aria-label="Recuadro para firmar con el dedo o el mouse"
            role="img"
            className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
          />
          {!hasInk && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-300">Firme aquí con el dedo</p>}
          <div className="pointer-events-none absolute bottom-8 left-6 right-6 border-b border-slate-200" />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={clear} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Borrar</button>
          <button type="button" onClick={() => void save()} disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary-light disabled:opacity-60">{saving ? 'Guardando firma…' : 'Confirmar firma'}</button>
          {value && <button type="button" onClick={() => setEditing(false)} className="text-xs text-slate-500 hover:underline">Cancelar</button>}
        </div>
        {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
      </div>
    </div>
  );
}
