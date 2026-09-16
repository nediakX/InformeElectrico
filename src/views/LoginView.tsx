import { useState } from 'react';
import { UserProfile } from '../types';

interface Props {
  onLogin: (user: UserProfile) => void;
}

export default function LoginView({ onLogin }: Props) {
  const [email, setEmail] = useState('carlos.mendoza@electrotecnica.cl');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'login' | 'register'>('login');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      onLogin({
        id: '1',
        name: 'Carlos Mendoza Rojas',
        rut: '12.345.678-9',
        licenseClass: 'D',
        company: 'Electrotécnica Sur Ltda.',
        email: 'carlos.mendoza@electrotecnica.cl',
        phone: '+56 9 8234 5678',
      });
    }, 1000);
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Left panel – dark navy */}
      <div className="hidden md:flex md:w-[45%] bg-primary flex-col justify-between p-12 relative overflow-hidden">
        {/* Background pattern */}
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

        {/* Logo */}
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

        {/* Steps */}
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

      {/* Right panel – form */}
      <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
        <div className="w-full max-w-sm">
          {/* Mobile logo */}
          <div className="flex md:hidden items-center gap-2 mb-8">
            <div className="w-9 h-9 bg-primary rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-accent" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <p className="text-primary font-bold text-xl">InfoElec</p>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mb-1">
            {tab === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
          </h2>
          <p className="text-slate-500 text-sm mb-6">
            {tab === 'login' ? 'Accede a tu cuenta de instalador' : 'Registra tu cuenta SEC'}
          </p>

          {/* Tab switcher */}
          <div className="flex bg-slate-200 rounded-lg p-0.5 mb-6">
            {(['login', 'register'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 py-1.5 text-sm font-semibold rounded-md transition-all ${
                  tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {t === 'login' ? 'Ingresar' : 'Registrarse'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Nombre completo
                </label>
                <input
                  type="text"
                  placeholder="Juan Pérez González"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Correo electrónico
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="instalador@empresa.cl"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all"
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
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all"
              />
            </div>

            {tab === 'register' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">RUT</label>
                  <input type="text" placeholder="12.345.678-9"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all"/>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Clase SEC</label>
                  <select className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all">
                    <option>Clase D</option>
                    <option>Clase B</option>
                    <option>Clase A</option>
                  </select>
                </div>
              </div>
            )}

            {tab === 'login' && (
              <div className="text-right">
                <button type="button" className="text-xs text-primary hover:text-primary-light font-medium">
                  ¿Olvidaste tu contraseña?
                </button>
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
                  Ingresando...
                </>
              ) : (
                tab === 'login' ? 'Iniciar sesión' : 'Crear cuenta'
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">
            Plataforma compatible con normativa SEC/RIC · Chile
          </p>
        </div>
      </div>
    </div>
  );
}
