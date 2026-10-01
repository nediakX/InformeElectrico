import { useState } from 'react';
import { updatePassword } from '../lib/auth';
import { checkPassword } from '../lib/security';
import { PasswordStrength } from '../components/SharedComponents';

interface Props {
  email?: string;
  onDone: () => void;
  onCancel: () => void;
  showToast?: (msg: string, type?: 'success' | 'info' | 'error' | 'warning') => void;
}

const inputClass = 'w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300';

export default function ResetPasswordView({ email, onDone, onCancel, showToast }: Props) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const check = checkPassword(password, email ? [email] : []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!check.acceptable) {
      setError(`La contraseña no es suficientemente segura: ${check.issues.join(', ').toLowerCase()}.`);
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      await updatePassword(password);
      showToast?.('Contraseña actualizada correctamente.', 'success');
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2 mb-8">
          <div className="w-9 h-9 bg-primary rounded-xl flex items-center justify-center">
            <svg className="w-5 h-5 text-accent" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
            </svg>
          </div>
          <p className="text-primary font-bold text-xl">InfoElec</p>
        </div>

        <h2 className="text-2xl font-bold text-slate-900 mb-1">Crea tu nueva contraseña</h2>
        <p className="text-slate-500 text-sm mb-6">
          {email ? <>Para la cuenta <strong className="text-slate-700">{email}</strong>. </> : null}
          Esta será tu contraseña para iniciar sesión de ahora en adelante.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Nueva contraseña</label>
            <input id="new-password" type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" autoFocus maxLength={128} placeholder="••••••••" className={inputClass} />
            <PasswordStrength check={check} visible={password.length > 0} />
          </div>

          <div>
            <label htmlFor="confirm-password" className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Confirmar nueva contraseña</label>
            <input id="confirm-password" type={show ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" maxLength={128} placeholder="••••••••" className={inputClass} />
            {confirmPassword && confirmPassword !== password && <p className="mt-1 text-xs text-danger">No coincide con la nueva contraseña.</p>}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="h-3.5 w-3.5" />
            Mostrar contraseñas
          </label>

          {error && <div role="alert" className="bg-danger-surface border border-danger/20 rounded-xl px-3.5 py-2.5"><p className="text-xs text-danger leading-relaxed">{error}</p></div>}

          <button type="submit" disabled={loading} className="w-full py-3 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl transition-all disabled:opacity-70">
            {loading ? 'Guardando…' : 'Guardar contraseña'}
          </button>
          <button type="button" onClick={onCancel} className="w-full text-xs text-slate-500 hover:text-slate-700 font-medium">
            Cancelar y cerrar sesión
          </button>
        </form>
      </div>
    </div>
  );
}
