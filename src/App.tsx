import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CreditCard,
  KeyRound,
  Languages,
  Monitor,
  Settings,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { apiJson } from './api';
import { AdminPanel } from './components/AdminPanel';
import { DashboardView } from './components/DashboardView';
import { ProgrammerPanel } from './components/ProgrammerPanel';
import { SHORTCUT_COLORS, ShortcutIcon } from './components/ShortcutIcon';
import { COPY } from './i18n';
import type {
  DashboardResponse,
  Lang,
  LoginMode,
  LoginResponse,
  PortalShortcut,
  PublicInfo,
} from './types';

type View =
  | { name: 'portal' }
  | { name: 'login'; mode: LoginMode }
  | { name: 'dashboard' }
  | { name: 'admin' }
  | { name: 'programmer' };

export function App() {
  const [lang, setLang] = useState<Lang>('fr');
  const [view, setView] = useState<View>({ name: 'portal' });
  const [publicInfo, setPublicInfo] = useState<PublicInfo | null>(null);
  const [shortcuts, setShortcuts] = useState<PortalShortcut[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  const [loginInput, setLoginInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const t = COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const loadBootstrap = useCallback(async () => {
    try {
      const [info, sc] = await Promise.all([
        apiJson<PublicInfo>('/api/public-info'),
        apiJson<{ shortcuts: PortalShortcut[] }>('/api/portal/shortcuts'),
      ]);
      setPublicInfo(info);
      setShortcuts(sc.shortcuts);
    } catch {
      // Keep UI usable while server boots
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (view.name === 'login') {
      inputRef.current?.focus();
    }
  }, [view]);

  const handleLogout = useCallback(async () => {
    if (token) {
      await apiJson('/api/logout', { method: 'POST' }, token).catch(() => {});
    }
    setToken(null);
    setDashboard(null);
    setRemainingMs(null);
    setLoginInput('');
    setLoginError(null);
    setView({ name: 'portal' });
  }, [token]);

  useEffect(() => {
    if (view.name !== 'dashboard' || !dashboard?.autoClose) {
      setRemainingMs(null);
      return;
    }
    const deadline = dashboard.expiresAt;
    const tick = () => {
      const left = deadline - Date.now();
      if (left <= 0) {
        handleLogout();
      } else {
        setRemainingMs(left);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [view.name, dashboard, handleLogout]);

  const openLogin = (mode: LoginMode) => {
    setLoginInput('');
    setLoginError(null);
    setView({ name: 'login', mode });
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (view.name !== 'login') return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const payload =
        view.mode === 'badge'
          ? { mode: 'badge', badge: loginInput }
          : { mode: view.mode, matricule: loginInput };
      const auth = await apiJson<LoginResponse>('/api/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const dash = await apiJson<DashboardResponse>(
        '/api/dashboard',
        {},
        auth.token,
      );
      setToken(auth.token);
      setDashboard(dash);
      setView({ name: 'dashboard' });
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Échec de connexion.',
      );
    } finally {
      setLoginBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1D1D1B]">
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-20 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() =>
              view.name === 'dashboard' ? handleLogout() : setView({ name: 'portal' })
            }
            className="flex items-center gap-3 text-start cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#004E9A] text-white font-bold flex items-center justify-center text-sm tracking-tight">
              GE
            </div>
            <div>
              <div className="font-bold text-sm text-[#1D1D1B] leading-tight">
                {t.brandSubtitle}
              </div>
              {publicInfo?.dataThroughDate && (
                <div className="text-[11px] text-slate-500 font-mono">
                  {t.dataThrough} {publicInfo.dataThroughDate}
                </div>
              )}
            </div>
          </button>

          <div className="flex items-center gap-2">
            {publicInfo?.isSampleDataset && (
              <span className="hidden sm:inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                {t.sampleBadge}
              </span>
            )}
            <button
              type="button"
              onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'العربية' : 'FR'}
            </button>
            <button
              type="button"
              onClick={() => setView({ name: 'admin' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.adminBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setView({ name: 'programmer' })}
              title={t.progBtn}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        {view.name === 'portal' && (
          <div className="space-y-8">
            <section className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs">
              <h1 className="text-2xl sm:text-3xl font-bold text-[#1D1D1B]">
                {t.portalTitle}
              </h1>
              <p className="text-slate-600 mt-2 max-w-2xl text-sm sm:text-base">
                {t.portalDesc}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
                {shortcuts.map((sc) => {
                  const palette = SHORTCUT_COLORS[sc.color] || SHORTCUT_COLORS.blue;
                  const title = lang === 'ar' ? sc.titleAr || sc.titleFr : sc.titleFr;
                  const desc =
                    lang === 'ar'
                      ? sc.descriptionAr || sc.descriptionFr
                      : sc.descriptionFr;

                  if (sc.kind === 'internal-badge') {
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => openLogin('badge')}
                        className={`text-start rounded-2xl border ${palette.border} ${palette.hover} bg-white p-5 transition-colors hover:shadow-sm cursor-pointer`}
                      >
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3 ${palette.badge}`}
                        >
                          <ShortcutIcon icon={sc.icon} className="w-5 h-5" />
                        </div>
                        <h2 className="font-bold text-[#1D1D1B]">{title}</h2>
                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                          {desc}
                        </p>
                      </button>
                    );
                  }

                  return (
                    <a
                      key={sc.id}
                      href={sc.url}
                      className={`block rounded-2xl border ${palette.border} ${palette.hover} bg-white p-5 transition-colors hover:shadow-sm`}
                    >
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3 ${palette.badge}`}
                      >
                        <ShortcutIcon icon={sc.icon} className="w-5 h-5" />
                      </div>
                      <h2 className="font-bold text-[#1D1D1B]">{title}</h2>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {desc}
                      </p>
                    </a>
                  );
                })}
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                {t.accessModes}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => openLogin('badge')}
                  className="text-start bg-white rounded-2xl border border-slate-200/80 hover:border-[#004E9A]/50 p-5 transition-colors cursor-pointer"
                >
                  <CreditCard className="w-5 h-5 text-[#004E9A] mb-2" />
                  <div className="font-semibold text-[#1D1D1B]">
                    {t.modeBadge}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {t.modeBadgeDesc}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => openLogin('kiosk')}
                  className="text-start bg-white rounded-2xl border border-slate-200/80 hover:border-[#004E9A]/50 p-5 transition-colors cursor-pointer"
                >
                  <Monitor className="w-5 h-5 text-[#004E9A] mb-2" />
                  <div className="font-semibold text-[#1D1D1B]">
                    {t.modeKiosk}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {t.modeKioskDesc}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => openLogin('standard')}
                  className="text-start bg-white rounded-2xl border border-slate-200/80 hover:border-[#004E9A]/50 p-5 transition-colors cursor-pointer"
                >
                  <UserCheck className="w-5 h-5 text-[#004E9A] mb-2" />
                  <div className="font-semibold text-[#1D1D1B]">
                    {t.modeStandard}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {t.modeStandardDesc}
                  </p>
                </button>
              </div>
            </section>
          </div>
        )}

        {view.name === 'login' && (
          <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-xs">
            <button
              type="button"
              onClick={() => setView({ name: 'portal' })}
              className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-[#004E9A] mb-5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              {t.backPortal}
            </button>

            <div className="w-12 h-12 rounded-2xl bg-[#004E9A]/10 text-[#004E9A] flex items-center justify-center mb-4">
              {view.mode === 'badge' ? (
                <CreditCard className="w-6 h-6" />
              ) : (
                <KeyRound className="w-6 h-6" />
              )}
            </div>
            <h1 className="text-xl font-bold text-[#1D1D1B]">
              {view.mode === 'badge' ? t.badgeTitle : t.matriculeTitle}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {view.mode === 'badge' ? t.badgeHint : t.matriculeHint}
            </p>

            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <input
                ref={inputRef}
                type="text"
                inputMode={view.mode === 'badge' ? 'text' : 'numeric'}
                maxLength={view.mode === 'badge' ? 40 : 4}
                required
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder={
                  view.mode === 'badge'
                    ? t.badgePlaceholder
                    : t.matriculePlaceholder
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-lg font-mono tracking-widest text-center outline-none focus:border-[#004E9A] focus:bg-white"
              />
              {loginError && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {loginError}
                </p>
              )}
              <button
                type="submit"
                disabled={loginBusy}
                className="w-full rounded-xl bg-[#004E9A] text-white py-3 text-sm font-semibold hover:bg-[#003A73] disabled:opacity-60 cursor-pointer"
              >
                {loginBusy ? t.connecting : t.connect}
              </button>
            </form>

            {publicInfo?.isSampleDataset && publicInfo.sampleMatricules.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <span>{t.sampleHint}</span>
                {publicInfo.sampleMatricules.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setLoginInput(m)}
                    className="font-mono px-2 py-0.5 rounded bg-slate-100 hover:bg-[#004E9A]/10 hover:text-[#004E9A] cursor-pointer"
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {view.name === 'dashboard' && dashboard && (
          <DashboardView
            data={dashboard}
            lang={lang}
            allowExportCsv={publicInfo?.allowExportCsv ?? true}
            allowPrint={publicInfo?.allowPrint ?? true}
            remainingMs={remainingMs}
            onLogout={handleLogout}
          />
        )}

        {view.name === 'admin' && (
          <AdminPanel
            publicInfo={publicInfo}
            onClose={() => setView({ name: 'portal' })}
            onPublicInfoChanged={loadBootstrap}
          />
        )}

        {view.name === 'programmer' && (
          <ProgrammerPanel
            publicInfo={publicInfo}
            onClose={() => setView({ name: 'portal' })}
            onUpdated={loadBootstrap}
          />
        )}
      </main>
    </div>
  );
}

export default App;
