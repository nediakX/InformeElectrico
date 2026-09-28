import { useState } from 'react';
import { resetPassword, resetPasswordWithCode, signIn } from '../lib/auth';

interface Props {
  /** Opcional: para mostrar avisos globales. */
  showToast?: (msg: string, type?: 'success' | 'info' | 'error' | 'warning') => void;
}

export default function LoginView({ showToast }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const openForgot = () => {
    setMode('forgot');
    setCodeSent(false);
    setCode('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setNotice('');
  };

  const backToLogin = () => {
    setMode('login');
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!email.trim() || !password) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }

    setLoading(true);
    try {
      await signIn(email, password);
      // App.tsx escucha onAuthStateChange y cambia de vista solo.
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // Paso 1: enviar el código al correo
  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('Escribe tu correo electrónico.');
      return;
    }
    setLoading(true);
    try {
      await resetPassword(email);
      setCodeSent(true);
      setNotice('Te enviamos un código a tu correo. Ingrésalo abajo junto con tu nueva contraseña.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // Paso 2: validar el código y guardar la contraseña nueva, todo dentro de la app
  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!code.trim()) return setError('Ingresa el código que te llegó al correo.');
    if (newPassword.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (newPassword !== confirmPassword) return setError('Las contraseñas no coinciden.');
    setLoading(true);
    try {
      await resetPasswordWithCode(email, code, newPassword);
      showToast?.('Contraseña actualizada correctamente.', 'success');
      // App.tsx detecta la sesión y te lleva al dashboard.
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Panel izquierdo */}
      <div className="hidden md:flex md:w-[45%] bg-primary flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-5">
          <svg width="100%" height="100%">
            <defs>
              <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="white" strokeWidth="1"/>
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)"/>
          </svg>
        </div>

        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 bg-accent rounded-xl flex items-center justify-center">
              <svg className="w-6 h-6 text-primary-dark" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <div>
              <p className="text-white font-bold text-xl tracking-tight">InfoElec</p>
              <p className="text-primary-surface/60 text-xs">Sistema de Informes SEC/RIC</p>
            </div>
          </div>

          <h1 className="text-3xl font-bold text-white leading-snug mb-4">
            Informes técnicos<br/>
            <span className="text-accent">sin papel.</span><br/>
            Sin demoras.
          </h1>
          <p className="text-primary-surface/70 text-sm leading-relaxed">
            Crea, edita y exporta informes de verificación eléctrica desde terreno.
            Compatible con normativa SEC/RIC chilena.
          </p>
        </div>

        <div className="relative z-10 space-y-4">
          {[
            { n: '01', title: 'Completa en terreno', desc: 'Llena datos y toma fotos directamente desde el sitio.' },
            { n: '02', title: 'Revisa en oficina', desc: 'Ajusta texto, reordena fotos, valida ensayos.' },
            { n: '03', title: 'Exporta al cliente', desc: 'Word o PDF con formato RIC listo para entregar.' },
          ].map(s => (
            <div key={s.n} className="flex items-start gap-4">
              <span className="text-accent font-mono font-bold text-sm mt-0.5">{s.n}</span>
              <div>
                <p className="text-white font-semibold text-sm">{s.title}</p>
                <p className="text-primary-surface/60 text-xs">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="relative z-10">
          <p className="text-primary-surface/40 text-xs">
            Informes conforme RIC N°1, DS 8/2019, NCh Elec 4/2003
          </p>
        </div>
      </div>

      {/* Panel derecho – formulario */}
      <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
        <div className="w-full max-w-sm">
          <div className="flex md:hidden items-center gap-2 mb-8">
            <div className="w-9 h-9 bg-primary rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-accent" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <p className="text-primary font-bold text-xl">InfoElec</p>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mb-1">
            {mode === 'login' ? 'Iniciar sesión' : 'Recuperar contraseña'}
          </h2>
          <p className="text-slate-500 text-sm mb-6">
            {mode === 'login' ? 'Accede a tu cuenta de instalador' : 'Te enviaremos un código a tu correo para crear una contraseña nueva.'}
          </p>

          {mode === 'login' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Correo electrónico
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="instalador@empresa.cl"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Contraseña
              </label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300"
              />
            </div>

            <div className="text-right">
              <button type="button" onClick={openForgot} className="text-xs text-primary hover:text-primary-light font-medium">
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 bg-danger-surface border border-danger/20 rounded-xl px-3.5 py-2.5">
                <svg className="w-4 h-4 text-danger shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <p className="text-xs text-danger leading-relaxed">{error}</p>
              </div>
            )}

            {notice && (
              <div className="flex items-start gap-2 bg-success-surface border border-success/20 rounded-xl px-3.5 py-2.5">
                <svg className="w-4 h-4 text-success shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                <p className="text-xs text-success leading-relaxed">{notice}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {loading ? (
                <>
                  <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                  Ingresando…
                </>
              ) : (
                'Iniciar sesión'
              )}
            </button>
          </form>
          ) : (
            <form onSubmit={codeSent ? handleConfirmReset : handleSendCode} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Correo electrónico</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  disabled={codeSent}
                  autoComplete="email"
                  placeholder="instalador@empresa.cl"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              {codeSent && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Código del correo</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={code}
                      onChange={e => setCode(e.target.value.replace(/\s/g, ''))}
                      maxLength={8}
                      autoComplete="one-time-code"
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300 font-mono tracking-widest"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Nueva contraseña</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Confirmar nueva contraseña</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300"
                    />
                  </div>
                </>
              )}

              {error && (
              <div className="flex items-start gap-2 bg-danger-surface border border-danger/20 rounded-xl px-3.5 py-2.5">
                <p className="text-xs text-danger leading-relaxed">{error}</p>
              </div>
            )}
            {notice && (
              <div className="flex items-start gap-2 bg-success-surface border border-success/20 rounded-xl px-3.5 py-2.5">
                <p className="text-xs text-success leading-relaxed">{notice}</p>
              </div>
            )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {loading ? (
                  <>
                    <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                    {codeSent ? 'Guardando…' : 'Enviando…'}
                  </>
                ) : codeSent ? 'Guardar nueva contraseña' : 'Enviar código'}
              </button>

              <div className="flex items-center justify-between text-xs">
                <button type="button" onClick={backToLogin} className="text-slate-500 hover:text-slate-700 font-medium">
                  ← Volver a iniciar sesión
                </button>
                {codeSent && (
                  <button type="button" onClick={() => { setCodeSent(false); setCode(''); setNotice(''); setError(''); }} className="text-primary hover:text-primary-light font-medium">
                    Reenviar código
                  </button>
                )}
              </div>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-slate-400">
            Plataforma compatible con normativa SEC/RIC · Chile
          </p>
        </div>
      </div>
    </div>
  );
}