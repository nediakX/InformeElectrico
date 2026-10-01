import { useState, useRef, useEffect } from 'react';
import { UserProfile, Instrument, LicenseClass } from '../types';
import { changePassword, CompanyData, getInitials, deleteAccount, fetchInstruments, fetchProfile, saveProfile, signOutEverywhere, syncInstruments } from '../lib/auth';
import { uploadImage } from '../lib/storage';
import { checkPassword, formatRut, isValidRut } from '../lib/security';
import { PasswordStrength } from '../components/SharedComponents';

interface Props {
  user: UserProfile;
  onUpdate: (u: UserProfile, company: CompanyData, instruments?: Instrument[]) => void;
  onBack: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'error' | 'warning') => void;
  onAccountDeleted: () => void;
  onSignedOutEverywhere: () => void;
}

const LICENSE_CLASSES: LicenseClass[] = ['A', 'B', 'D'];

const LICENSE_DESCRIPTIONS: Record<LicenseClass, string> = {
  A: 'Instalaciones de todo tipo, sin límite de potencia',
  B: 'Instalaciones hasta 2.000 kVA',
  D: 'Instalaciones domiciliarias y similares hasta 150 kW',
};

type ProfileTab = 'personal' | 'empresa' | 'instrumentos' | 'seguridad';

export default function ProfileView({ user, onUpdate, onBack, showToast, onAccountDeleted, onSignedOutEverywhere }: Props) {
  const [tab, setTab] = useState<ProfileTab>('personal');
  const [form, setForm] = useState({ ...user });
  const [company, setCompany] = useState<CompanyData>({ name: '', rut: '', address: '', website: '', logoUrl: '', signatureUrl: '' });
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [originalInstruments, setOriginalInstruments] = useState<Instrument[]>([]);
  const [saving, setSaving] = useState(false);
  const [logoUrl, setLogoUrl] = useState('');
  const [firmUrl, setFirmUrl] = useState('');
  const logoRef = useRef<HTMLInputElement>(null);
  const firmRef = useRef<HTMLInputElement>(null);
  const [dirty, setDirty] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([fetchProfile(user.id, user.email), fetchInstruments()]).then(([profile, loadedInstruments]) => {
      if (!active) return;
      setCompany(profile.company);
      setLogoUrl(profile.company.logoUrl);
      setFirmUrl(profile.company.signatureUrl);
      setInstruments(loadedInstruments);
      setOriginalInstruments(loadedInstruments);
    }).catch(error => {
      if (active) showToast(`No se pudieron cargar los datos del perfil: ${(error as Error).message}`, 'error');
    });
    return () => { active = false; };
  }, [user.id, user.email, showToast]);

  const handleChangePassword = async () => {
    if (!currentPassword) return showToast('Ingresa tu contraseña actual.', 'error');
    if (!checkPassword(newPassword, [user.email, user.name]).acceptable) return showToast('La nueva contraseña no es suficientemente segura.', 'error');
    if (newPassword !== confirmNewPassword) return showToast('Las contraseñas nuevas no coinciden.', 'error');

    setChangingPassword(true);
    try {
      await changePassword(user.email, currentPassword, newPassword);
      showToast('Contraseña actualizada correctamente.', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (error) {
      showToast((error as Error).message, 'error');
    } finally {
      setChangingPassword(false);
    }
  };

  const patch = (p: Partial<typeof form>) => { setForm(f => ({ ...f, ...p })); setDirty(true); };
  const patchCompany = (p: Partial<typeof company>) => { setCompany(c => ({ ...c, ...p })); setDirty(true); };

  const handleSave = async () => {
    if (form.rut && !isValidRut(form.rut)) return showToast('El RUT del instalador no es válido.', 'error');
    if (company.rut && !isValidRut(company.rut)) return showToast('El RUT de la empresa no es válido.', 'error');
    setSaving(true);
    try {
      const nextUser = { ...user, ...form, email: user.email, company: company.name };
      const nextCompany = { ...company, logoUrl, signatureUrl: firmUrl };
      await saveProfile(user.id, nextUser, nextCompany);
      const syncedInstruments = await syncInstruments(user.id, instruments, originalInstruments);
      setInstruments(syncedInstruments);
      setOriginalInstruments(syncedInstruments);
      onUpdate(nextUser, nextCompany, syncedInstruments);
      setDirty(false);
      showToast('Perfil actualizado correctamente', 'success');
    } catch (error) {
      showToast(`No se pudo guardar el perfil: ${(error as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleInstrument = (id: string) => {
    setInstruments(ins => ins.map(i => i.id === id ? { ...i, selected: !i.selected } : i));
    setDirty(true);
  };
  const updateCalib = (id: string, date: string) => {
    setInstruments(ins => ins.map(i => i.id === id ? { ...i, calibrationDate: date } : i));
    setDirty(true);
  };
  const updateModel = (id: string, model: string) => {
    setInstruments(ins => ins.map(i => i.id === id ? { ...i, model } : i));
    setDirty(true);
  };

  const TABS: { key: ProfileTab; label: string; icon: React.ReactElement }[] = [
    {
      key: 'personal', label: 'Personal',
      icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
    },
    {
      key: 'empresa', label: 'Empresa',
      icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>,
    },
    {
      key: 'instrumentos', label: 'Instrumentos',
      icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>,
    },
    {
      key: 'seguridad', label: 'Seguridad',
      icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Header */}
      <div className="bg-primary text-white">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-lg bg-primary-light/40 hover:bg-primary-light flex items-center justify-center transition-colors shrink-0"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
            </svg>
          </button>
          <div className="flex items-center gap-4 flex-1 min-w-0">
            {/* Avatar */}
            <div className="w-12 h-12 rounded-full bg-accent flex items-center justify-center text-primary-dark font-bold text-lg shrink-0">
              {getInitials(user.name, user.email)}
            </div>
            <div className="min-w-0">
              <p className="font-bold leading-tight truncate">{user.name || user.email}</p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs bg-accent/20 text-accent px-2 py-0.5 rounded font-semibold border border-accent/30">
                  Clase {user.licenseClass}
                </span>
                <span className="text-xs text-primary-surface/60">{user.rut}</span>
              </div>
            </div>
          </div>
          {dirty && (
            <button
              onClick={handleSave}
              className="shrink-0 bg-accent hover:bg-accent-dark text-primary-dark px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
            >
              Guardar
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="max-w-2xl mx-auto px-4 flex gap-0 border-t border-primary-light/30 overflow-x-auto">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 px-4 py-3 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                tab === t.key
                  ? 'border-accent text-accent'
                  : 'border-transparent text-primary-surface/60 hover:text-primary-surface/80'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 max-w-2xl mx-auto w-full px-4 py-6 space-y-5">
        {tab === 'personal' && (
          <>
            <Section title="Datos del instalador" subtitle="Información que aparece en los encabezados de tus informes">
              <Field label="Nombre completo">
                <Input value={form.name} onChange={e => patch({ name: e.target.value })} placeholder="Carlos Mendoza Rojas" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="RUT">
                  <Input value={form.rut} onChange={e => patch({ rut: e.target.value })} onBlur={() => form.rut && patch({ rut: formatRut(form.rut) })} maxLength={12} placeholder="12.345.678-9" />
                  {form.rut.length > 3 && !isValidRut(form.rut) && <p className="mt-1 text-xs text-warning">RUT inválido.</p>}
                </Field>
                <Field label="Teléfono">
                  <Input value={form.phone} onChange={e => patch({ phone: e.target.value })} placeholder="+56 9 1234 5678" />
                </Field>
              </div>
              <Field label="Correo electrónico">
                <Input type="email" value={user.email} readOnly disabled className="opacity-70 cursor-not-allowed" />
                <p className="mt-1 text-xs text-slate-400">El correo de acceso no se puede cambiar desde aquí.</p>
              </Field>
            </Section>

            <Section title="Licencia SEC" subtitle="Clase de instalador eléctrico habilitado">
              <div className="grid grid-cols-3 gap-3">
                {LICENSE_CLASSES.map(cls => (
                  <button
                    key={cls}
                    onClick={() => patch({ licenseClass: cls })}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${
                      form.licenseClass === cls
                        ? 'border-primary bg-primary-surface shadow-sm'
                        : 'border-slate-200 bg-white hover:border-primary/30'
                    }`}
                  >
                    <p className={`text-xl font-black mb-1 ${form.licenseClass === cls ? 'text-primary' : 'text-slate-300'}`}>
                      {cls}
                    </p>
                    <p className={`text-xs font-semibold ${form.licenseClass === cls ? 'text-primary' : 'text-slate-500'}`}>
                      Clase {cls}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{LICENSE_DESCRIPTIONS[cls]}</p>
                  </button>
                ))}
              </div>
              <div className="mt-3 p-3 bg-primary-surface rounded-xl border border-primary/15 flex gap-2">
                <svg className="w-4 h-4 text-primary shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <p className="text-xs text-primary-light">La clase de licencia aparece en el pie de página de cada informe junto a tu nombre.</p>
              </div>
            </Section>
          </>
        )}

        {tab === 'empresa' && (
          <>
            <Section title="Datos de la empresa" subtitle="Aparece en la portada del informe">
              <Field label="Nombre de la empresa">
                <Input value={company.name} onChange={e => patchCompany({ name: e.target.value })} placeholder="CM Ingenierías Corporativas SpA" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="RUT empresa">
                  <Input value={company.rut} onChange={e => patchCompany({ rut: e.target.value })} onBlur={() => company.rut && patchCompany({ rut: formatRut(company.rut) })} maxLength={12} placeholder="77.716.692-1" />
                </Field>
                <Field label="Sitio web">
                  <Input value={company.website} onChange={e => patchCompany({ website: e.target.value })} placeholder="www.empresa.cl" />
                </Field>
              </div>
              <Field label="Dirección">
                <Input value={company.address} onChange={e => patchCompany({ address: e.target.value })} placeholder="Av. Providencia 1650, Santiago" />
              </Field>
            </Section>

            <Section title="Logo y firma" subtitle="Se incluyen en la portada y pie de página de los informes">
              <div className="grid grid-cols-2 gap-4">
                <UploadBox
                  label="Logo empresa"
                  hint="PNG/JPG, fondo blanco"
                  url={logoUrl}
                  onUpload={url => { setLogoUrl(url); setDirty(true); }}
                  onClear={() => { setLogoUrl(''); setDirty(true); }}
                  inputRef={logoRef}
                  userId={user.id}
                  folder="empresa"
                  onError={msg => showToast(msg, 'error')}
                  icon={
                    <svg className="w-7 h-7 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/>
                      <polyline points="21 15 16 10 5 21"/>
                    </svg>
                  }
                />
                <UploadBox
                  label="Firma digital"
                  hint="PNG con fondo transparente"
                  url={firmUrl}
                  onUpload={url => { setFirmUrl(url); setDirty(true); }}
                  onClear={() => { setFirmUrl(''); setDirty(true); }}
                  inputRef={firmRef}
                  userId={user.id}
                  folder="empresa"
                  onError={msg => showToast(msg, 'error')}
                  icon={
                    <svg className="w-7 h-7 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M20 20H7L3 3"/><path d="M6.5 17.5C8 16 8 13 9.5 10s3.5-4 5-3.5S17 9 17 11.5c0 3-2 5-3.5 5S11 15 11 13c0-2 2-3 4-2"/>
                    </svg>
                  }
                />
              </div>
            </Section>
          </>
        )}

        {tab === 'instrumentos' && (
          <>
            <Section
              title="Mis instrumentos habituales"
              subtitle="Se autocompletarán en el paso 2 de cada informe nuevo que crees"
            >
              <div className="space-y-3">
                {instruments.map(inst => (
                  <div
                    key={inst.id}
                    className={`rounded-xl border p-4 transition-all ${
                      inst.selected ? 'border-primary/30 bg-primary-surface/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        onClick={() => toggleInstrument(inst.id)}
                        className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${
                          inst.selected ? 'bg-primary border-primary' : 'border-slate-300 bg-white hover:border-primary/50'
                        }`}
                      >
                        {inst.selected && (
                          <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                            <polyline points="20 6 9 17 4 12"/>
                          </svg>
                        )}
                      </button>
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            value={inst.name}
                            onChange={e => { setInstruments(ins => ins.map(i => i.id === inst.id ? { ...i, name: e.target.value } : i)); setDirty(true); }}
                            aria-label="Nombre del instrumento"
                            className={`flex-1 min-w-0 bg-transparent text-sm font-semibold outline-none border-b border-transparent focus:border-slate-200 ${inst.selected ? 'text-primary' : 'text-slate-500'}`}
                          />
                          <button type="button" onClick={() => { setInstruments(ins => ins.filter(i => i.id !== inst.id)); setDirty(true); }} className="text-xs text-slate-400 hover:text-danger">Quitar</button>
                        </div>
                        {inst.selected ? (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="text-xs text-slate-500 mb-1 block">N° de serie</label>
                              <input
                                value={inst.serialNumber ?? ''}
                                onChange={e => { setInstruments(ins => ins.map(i => i.id === inst.id ? { ...i, serialNumber: e.target.value } : i)); setDirty(true); }}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:border-primary/40 bg-white font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-xs text-slate-500 mb-1 block">Modelo</label>
                              <input
                                value={inst.model}
                                onChange={e => updateModel(inst.id, e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:border-primary/40 bg-white font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-xs text-slate-500 mb-1 block">Fecha calibración</label>
                              <input
                                type="date"
                                value={inst.calibrationDate}
                                onChange={e => updateCalib(inst.id, e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:border-primary/40 bg-white"
                              />
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 font-mono">{inst.model}</p>
                        )}
                      </div>
                    </div>

                    {inst.selected && inst.calibrationDate && (
                      <CalibStatus date={inst.calibrationDate} />
                    )}
                  </div>
                ))}
              </div>

              <button
                onClick={() => {
                  const newId = `custom-${Date.now()}`;
                  setInstruments(ins => [...ins, { id: newId, name: 'Nuevo instrumento', model: '', selected: true, calibrationDate: '' }]);
                  setDirty(true);
                }}
                className="mt-3 w-full py-2.5 border-2 border-dashed border-slate-300 rounded-xl text-sm text-slate-500 hover:border-primary/50 hover:text-primary transition-colors flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Agregar instrumento
              </button>
            </Section>
          </>
        )}

        {tab === 'seguridad' && (
          <>
            <Section title="Cambiar contraseña" subtitle="Mínimo 10 caracteres, combinando mayúsculas, números y símbolos">
              <Field label="Contraseña actual">
                <Input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} placeholder="••••••••" />
              </Field>
              <Field label="Nueva contraseña">
                <Input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" placeholder="••••••••" />
                <PasswordStrength check={checkPassword(newPassword, [user.email, user.name])} visible={newPassword.length > 0} />
              </Field>
              <Field label="Confirmar nueva contraseña">
                <Input type="password" value={confirmNewPassword} onChange={e => setConfirmNewPassword(e.target.value)} placeholder="••••••••" />
              </Field>
              <button
                onClick={handleChangePassword}
                disabled={changingPassword}
                className="w-full py-2.5 bg-primary hover:bg-primary-light text-white font-semibold rounded-xl text-sm transition-colors disabled:opacity-70"
              >
                {changingPassword ? 'Cambiando…' : 'Cambiar contraseña'}
              </button>
            </Section>

            <Section title="Sesiones" subtitle="Si perdiste un equipo o usaste un computador compartido">
              <p className="text-xs text-slate-500">La sesión se cierra sola tras 30 minutos sin actividad. Puedes cerrar todas tus sesiones abiertas en otros celulares o computadores.</p>
              <button
                onClick={async () => {
                  try { await signOutEverywhere(); onSignedOutEverywhere(); }
                  catch (error) { showToast((error as Error).message, 'error'); }
                }}
                className="w-full py-2.5 border border-slate-200 hover:border-primary/40 hover:text-primary text-slate-600 font-semibold rounded-xl text-sm transition-colors"
              >
                Cerrar sesión en todos los dispositivos
              </button>
            </Section>

            <Section title="Zona de peligro" subtitle="">
              <button onClick={() => setDeleteModalOpen(true)} className="w-full py-2.5 border border-danger/30 bg-danger-surface hover:bg-danger hover:text-white text-danger font-semibold rounded-xl text-sm transition-colors">
                Eliminar cuenta
              </button>
            </Section>
          </>
        )}

        {/* Save button bottom */}
        {dirty && (
          <div className="sticky bottom-0 pb-4">
            <button
              onClick={handleSave}
              disabled={saving}
              className="w-full py-3 disabled:opacity-70 bg-primary hover:bg-primary-light text-white font-bold rounded-xl shadow-lg transition-colors flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
              Guardar cambios
            </button>
          </div>
        )}
      </div>

      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => !deletingAccount && setDeleteModalOpen(false)} />
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">¿Eliminar tu cuenta?</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">Esta acción eliminará tu cuenta y tus informes. Confirma con tu contraseña para continuar.</p>
            <label className="mt-5 block text-xs font-semibold uppercase tracking-wide text-slate-600">Contraseña actual</label>
            <Input type="password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} placeholder="••••••••" autoFocus />
            <div className="mt-5 flex gap-2">
              <button onClick={() => setDeleteModalOpen(false)} disabled={deletingAccount} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancelar</button>
              <button
                onClick={async () => {
                  if (!deletePassword) return showToast('Ingresa tu contraseña para confirmar.', 'error');
                  setDeletingAccount(true);
                  try {
                    await deleteAccount(user.email, deletePassword);
                    showToast('Cuenta eliminada correctamente.', 'success');
                    onAccountDeleted();
                  } catch (error) {
                    showToast((error as Error).message, 'error');
                    setDeletingAccount(false);
                  }
                }}
                disabled={deletingAccount}
                className="flex-1 rounded-xl bg-danger py-2.5 text-sm font-semibold text-white hover:bg-danger/90 disabled:opacity-60"
              >
                {deletingAccount ? 'Eliminando...' : 'Eliminar cuenta'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function Section({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
      <div className="border-b border-slate-100 pb-3">
        <p className="font-bold text-slate-900">{title}</p>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">{label}</label>
      {children}
    </div>
  );
}

function Input({ className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 outline-none focus:border-primary/50 focus:bg-white focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-slate-300 ${className}`}
    />
  );
}

function UploadBox({ label, hint, url, onUpload, onClear, inputRef, icon, userId, folder, onError }: {
  label: string; hint: string; url: string;
  onUpload: (url: string) => void; onClear: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  icon: React.ReactElement;
  userId: string; folder: string; onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const handle = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      onUpload(await uploadImage(userId, file, folder));
    } catch (error) {
      onError(`No se pudo subir la imagen: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  if (url) {
    return (
      <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-square bg-slate-50">
        <img src={url} alt={label} className="w-full h-full object-contain p-3" />
        <button onClick={onClear} className="absolute top-2 right-2 w-6 h-6 bg-danger/90 text-white rounded-full flex items-center justify-center">
          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    );
  }
  return (
    <div
      onClick={() => inputRef.current?.click()}
      className="aspect-square border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-primary/50 hover:bg-primary-surface/20 transition-all text-center p-3"
    >
      {icon}
      <div>
        <p className="text-xs font-semibold text-slate-500">{busy ? 'Subiendo…' : label}</p>
        <p className="text-xs text-slate-400">{hint}</p>
      </div>
      <input ref={inputRef} type="file" accept="image/*" className="hidden"
        onChange={e => { void handle(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function CalibStatus({ date }: { date: string }) {
  const calibDate = new Date(date);
  const now = new Date();
  const msPerYear = 365 * 24 * 60 * 60 * 1000;
  const ageMs = now.getTime() - calibDate.getTime();
  const isExpired = ageMs > msPerYear;
  const isExpiringSoon = !isExpired && ageMs > msPerYear * 0.75;

  if (!isExpired && !isExpiringSoon) return null;

  return (
    <div className={`mt-2 flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg ${isExpired ? 'bg-danger-surface text-danger' : 'bg-warning-surface text-warning'}`}>
      <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
        <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
      {isExpired ? 'Calibración vencida — actualizar urgente' : 'Calibración por vencer en los próximos 3 meses'}
    </div>
  );
}