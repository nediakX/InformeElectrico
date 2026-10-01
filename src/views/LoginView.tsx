import { useEffect, useState } from 'react';
import { resetPassword, signIn } from '../lib/auth';
import { loginLockRemaining, registerLoginFailure, resetLoginFailures } from '../lib/security';
import { DEFAULT_COMPANY } from '../lib/company';

interface Props {
  /** Opcional: para mostrar avisos globales. */
  showToast?: (msg: string, type?: 'success' | 'info' | 'error' | 'warning') => void;
}

const REMEMBER_KEY = 'infoelec-remember-email';
const inputClass = 'w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300';

function readRemembered(): string {
  try { return localStorage.getItem(REMEMBER_KEY) || ''; } catch { return ''; }
}

export default function LoginView({ showToast }: Props) {
  const [email, setEmail] = useState(readRemembered);
  const [remember, setRemember] = useState(() => Boolean(readRemembered()));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [linkSent, setLinkSent] = useState(false);
  const [lockMs, setLockMs] = useState(loginLockRemaining);

  // Cuenta regresiva del bloqueo por intentos fallidos.
  useEffect(() => {
    if (lockMs <= 0) return;
    const timer = setInterval(() => setLockMs(loginLockRemaining()), 1000);
    return () => clearInterval(timer);
  }, [lockMs > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const openForgot = () => {
    setMode('forgot');
    setLinkSent(false);
    setError('');
    setNotice('');
  };

  const backToLogin = () => {
    setMode('login');
    setError('');
    setNotice('');
  };

  const detectCaps = (e: React.KeyboardEvent) => setCapsLock(e.getModifierState?.('CapsLock') ?? false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (loginLockRemaining() > 0) return;

    if (!email.trim() || !password) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('El correo no tiene un formato válido.');
      return;
    }

    setLoading(true);
    try {
      await signIn(email, password);
      resetLoginFailures();
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
        else localStorage.removeItem(REMEMBER_KEY);
      } catch { /* sin storage */ }
      setPassword('');
      // App.tsx escucha onAuthStateChange y cambia de vista solo.
    } catch (err) {
      const message = (err as Error).message;
      // Solo los fallos de credenciales cuentan para el bloqueo (no los de red).
      if (/incorrectos/.test(message)) {
        const locked = registerLoginFailure();
        if (locked) {
          setLockMs(locked);
          setError(`Demasiados intentos fallidos. Por seguridad espera ${Math.ceil(locked / 1000)} segundos o recupera tu contraseña.`);
        } else {
          setError(message);
        }
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  // Envía el enlace de recuperación. Al abrirlo, la app muestra su propia
  // pantalla para escribir la contraseña nueva (ResetPasswordView).
  const handleSendLink = async (e: React.FormEvent) => {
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
    } catch (err) {
      // Solo se informan errores de red o de límite; nunca si el correo existe o no.
      const message = (err as Error).message;
      if (/conexión|límite|intentos/i.test(message)) {
        setError(message);
        setLoading(false);
        return;
      }
    }
    setLinkSent(true);
    setNotice('Si el correo está registrado, recibirás un enlace para crear una nueva contraseña. Revisa también la carpeta de spam.');
    showToast?.('Solicitud de recuperación enviada', 'success');
    setLoading(false);
  };

  const locked = lockMs > 0;

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Panel izquierdo */}
      <div className="hidden md:flex md:w-[45%] bg-primary flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-5">
          <svg width="100%" height="100%" aria-hidden="true">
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
              <svg className="w-6 h-6 text-primary-dark" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <div>
              <p className="text-white font-bold text-xl tracking-tight">InfoElec</p>
              <p className="text-primary-surface/60 text-xs">{DEFAULT_COMPANY.name}</p>
            </div>
          </div>

          <h1 className="text-3xl font-bold text-white leading-snug mb-4">
            Informes técnicos<br/>
            <span className="text-accent">y cotizaciones</span><br/>
            en un solo lugar.
          </h1>
          <p className="text-primary-surface/70 text-sm leading-relaxed">
            Levanta la instalación en terreno, calcula el cuadro de cargas, registra ensayos y entrega
            el informe y la propuesta económica al cliente, conforme a la normativa SEC.
          </p>
        </div>

        <div className="relative z-10 space-y-4">
          {[
            { n: '01', title: 'Completa en terreno', desc: 'Datos, fotos y mediciones, incluso sin conexión.' },
            { n: '02', title: 'Automatiza el análisis', desc: 'Observaciones con norma, ensayos evaluados y conclusiones sugeridas.' },
            { n: '03', title: 'Entrega al cliente', desc: 'Informe Word/PDF y cotización Excel con gráficos.' },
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
          <p className="text-primary-surface/40 text-xs">DS 8/2019 · Pliegos técnicos RIC · NCh Elec 4/2003</p>
        </div>
      </div>

      {/* Panel derecho – formulario */}
      <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
        <div className="w-full max-w-sm">
          <div className="flex md:hidden items-center gap-2 mb-8">
            <div className="w-9 h-9 bg-primary rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-accent" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <div>
              <p className="text-primary font-bold text-xl leading-none">InfoElec</p>
              <p className="text-[11px] text-slate-400">{DEFAULT_COMPANY.name}</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mb-1">
            {mode === 'login' ? 'Iniciar sesión' : 'Recuperar contraseña'}
          </h2>
          <p className="text-slate-500 text-sm mb-6">
            {mode === 'login' ? 'Accede con tu cuenta de la empresa' : 'Te enviaremos un enlace a tu correo para crear una contraseña nueva.'}
          </p>

          {mode === 'login' ? (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Correo electrónico
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="username"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={254}
                placeholder="nombre@empresa.cl"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  onKeyUp={detectCaps}
                  onKeyDown={detectCaps}
                  autoComplete="current-password"
                  maxLength={128}
                  placeholder="••••••••"
                  className={`${inputClass} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-primary"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  ) : (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  )}
                </button>
              </div>
              {capsLock && <p className="mt-1.5 text-xs font-medium text-warning">Bloq Mayús está activado.</p>}
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="h-3.5 w-3.5 accent-[#0C2D4E]" />
                Recordar mi correo
              </label>
              <button type="button" onClick={openForgot} className="text-xs text-primary hover:text-primary-light font-medium">
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 bg-danger-surface border border-danger/20 rounded-xl px-3.5 py-2.5">
                <svg className="w-4 h-4 text-danger shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <p className="text-xs text-danger leading-relaxed">{error}</p>
              </div>
            )}

            {notice && (
              <div role="status" className="flex items-start gap-2 bg-success-surface border border-success/20 rounded-xl px-3.5 py-2.5">
                <p className="text-xs text-success leading-relaxed">{notice}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || locked}
              className="w-full py-3 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                  Ingresando…
                </>
              ) : locked ? (
                `Espera ${Math.ceil(lockMs / 1000)} s`
              ) : (
                'Iniciar sesión'
              )}
            </button>
          </form>
          ) : (
            <form onSubmit={handleSendLink} className="space-y-4" noValidate>
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Correo electrónico</label>
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  maxLength={254}
                  placeholder="nombre@empresa.cl"
                  className={inputClass}
                />
              </div>

              {error && <div role="alert" className="bg-danger-surface border border-danger/20 rounded-xl px-3.5 py-2.5"><p className="text-xs text-danger leading-relaxed">{error}</p></div>}
              {notice && <div role="status" className="bg-success-surface border border-success/20 rounded-xl px-3.5 py-2.5"><p className="text-xs text-success leading-relaxed">{notice}</p></div>}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl transition-all disabled:opacity-70"
              >
                {loading ? 'Enviando…' : linkSent ? 'Reenviar enlace' : 'Enviar enlace'}
              </button>

              <button type="button" onClick={backToLogin} className="text-xs text-slate-500 hover:text-slate-700 font-medium">
                ← Volver a iniciar sesión
              </button>
            </form>
          )}

          <div className="mt-8 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            Conexión cifrada · Cierre automático por inactividad
          </div>
        </div>
      </div>
    </div>
  );
}
