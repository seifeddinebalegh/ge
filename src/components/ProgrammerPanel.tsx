import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Plus, Save, Settings, Trash2 } from 'lucide-react';
import { apiJson } from '../api';
import type {
  AdminAuthResponse,
  PortalShortcut,
  PortalShortcutColor,
  PortalShortcutIcon,
  PublicInfo,
  TimerSettings,
} from '../types';

interface ProgrammerPanelProps {
  publicInfo: PublicInfo | null;
  onClose: () => void;
  onUpdated: () => void;
}

const TIMER_LABELS: { key: keyof TimerSettings; label: string }[] = [
  { key: 'badgeScan', label: 'Écran scan badge' },
  { key: 'badgeDashboard', label: 'Tableau de bord (Badge)' },
  { key: 'kioskLogin', label: 'Écran connexion (Kiosque)' },
  { key: 'kioskDashboard', label: 'Tableau de bord (Kiosque)' },
  { key: 'standardLogin', label: 'Écran connexion (Standard)' },
  { key: 'standardDashboard', label: 'Tableau de bord (Standard)' },
  { key: 'externalGlobal', label: 'Minuterie globale externe' },
];

export function ProgrammerPanel({
  publicInfo,
  onClose,
  onUpdated,
}: ProgrammerPanelProps) {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [shortcuts, setShortcuts] = useState<PortalShortcut[]>([]);
  const [timers, setTimers] = useState<TimerSettings | null>(null);

  const [newTitleFr, setNewTitleFr] = useState('');
  const [newTitleAr, setNewTitleAr] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newDescFr, setNewDescFr] = useState('');
  const [newColor, setNewColor] = useState<PortalShortcutColor>('blue');
  const [newIcon, setNewIcon] = useState<PortalShortcutIcon>('globe');

  const loadData = useCallback(async (authToken: string) => {
    const [scRes, tmRes] = await Promise.all([
      apiJson<{ shortcuts: PortalShortcut[] }>('/api/portal/shortcuts'),
      apiJson<{ timers: TimerSettings }>('/api/programmer/timers', {}, authToken),
    ]);
    setShortcuts(scRes.shortcuts);
    setTimers(tmRes.timers);
  }, []);

  useEffect(() => {
    if (token) {
      loadData(token).catch((err) => setError(err.message));
    }
  }, [token, loadData]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<AdminAuthResponse>('/api/programmer/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setToken(res.token);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Accès refusé.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddShortcut = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiJson<{ shortcuts: PortalShortcut[] }>(
        '/api/programmer/shortcuts',
        {
          method: 'POST',
          body: JSON.stringify({
            titleFr: newTitleFr,
            titleAr: newTitleAr || newTitleFr,
            descriptionFr: newDescFr,
            descriptionAr: newDescFr,
            url: newUrl,
            icon: newIcon,
            color: newColor,
          }),
        },
        token,
      );
      setShortcuts(res.shortcuts);
      setNewTitleFr('');
      setNewTitleAr('');
      setNewUrl('');
      setNewDescFr('');
      setMessage('Raccourci ajouté.');
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteShortcut = async (id: string) => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ shortcuts: PortalShortcut[] }>(
        `/api/programmer/shortcuts/${id}`,
        { method: 'DELETE' },
        token,
      );
      setShortcuts(res.shortcuts);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTimers = async () => {
    if (!token || !timers) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiJson<{ timers: TimerSettings; message: string }>(
        '/api/programmer/timers',
        { method: 'PUT', body: JSON.stringify({ timers }) },
        token,
      );
      setTimers(res.timers);
      setMessage(res.message);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <div className="max-w-md mx-auto bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-[#004E9A] mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour au portail
        </button>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#1D1D1B]">
              Espace Programmateur
            </h1>
            <p className="text-xs text-slate-500">
              {publicInfo?.programmerNeedsSetup
                ? 'Configurez PROGRAMMER_PASSCODE dans .env pour activer cet espace.'
                : 'Gérez les raccourcis du portail et les chronomètres de session.'}
            </p>
          </div>
        </div>
        <form onSubmit={handleLogin} className="space-y-4">
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe programmateur"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#004E9A]"
          />
          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#1D1D1B] text-white py-2.5 text-sm font-semibold hover:bg-slate-800 cursor-pointer"
          >
            {busy ? 'Connexion...' : 'Ouvrir'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between bg-white rounded-2xl border border-slate-200 p-5">
        <h1 className="text-lg font-bold text-[#1D1D1B]">
          Configuration Programmateur
        </h1>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-[#1D1D1B] text-white px-3.5 py-2 text-sm font-medium hover:bg-slate-800 cursor-pointer"
        >
          Fermer
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      {/* Shortcuts */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h2 className="font-semibold text-[#1D1D1B]">Raccourcis du portail</h2>
        <div className="divide-y divide-slate-100">
          {shortcuts.map((sc) => (
            <div
              key={sc.id}
              className="py-3 flex items-center justify-between gap-4"
            >
              <div>
                <p className="font-medium text-sm text-[#1D1D1B]">
                  {sc.titleFr}
                </p>
                <p className="text-xs text-slate-500">
                  {sc.kind === 'internal-badge' ? 'Interne (Mode badge)' : sc.url}
                </p>
              </div>
              {sc.kind === 'external' && (
                <button
                  type="button"
                  onClick={() => handleDeleteShortcut(sc.id)}
                  className="text-red-600 hover:bg-red-50 p-2 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddShortcut}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100"
        >
          <input
            type="text"
            required
            value={newTitleFr}
            onChange={(e) => setNewTitleFr(e.target.value)}
            placeholder="Titre FR"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={newTitleAr}
            onChange={(e) => setNewTitleAr(e.target.value)}
            placeholder="Titre AR (optionnel)"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="https://..."
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={newDescFr}
            onChange={(e) => setNewDescFr(e.target.value)}
            placeholder="Description courte"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <select
            value={newColor}
            onChange={(e) => setNewColor(e.target.value as PortalShortcutColor)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="blue">Bleu</option>
            <option value="orange">Orange</option>
            <option value="gold">Or</option>
            <option value="emerald">Émeraude</option>
            <option value="slate">Ardoise</option>
          </select>
          <select
            value={newIcon}
            onChange={(e) => setNewIcon(e.target.value as PortalShortcutIcon)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="globe">Globe</option>
            <option value="users">Utilisateurs</option>
            <option value="file-text">Document</option>
            <option value="calendar">Calendrier</option>
            <option value="building">Bâtiment</option>
            <option value="heart-pulse">Santé</option>
            <option value="laptop">Portail web</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#004E9A] text-white px-4 py-2 text-sm font-medium hover:bg-[#003A73] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Ajouter raccourci
          </button>
        </form>
      </div>

      {/* Timers */}
      {timers && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-[#1D1D1B]">
              Chronomètres de session
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveTimers}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#004E9A] text-white px-4 py-2 text-sm font-medium hover:bg-[#003A73] cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Enregistrer
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {TIMER_LABELS.map(({ key, label }) => {
              const cfg = timers[key];
              return (
                <div
                  key={key}
                  className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[#1D1D1B]">{label}</p>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 mt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfg.resetOnActivity}
                        onChange={(e) =>
                          setTimers({
                            ...timers,
                            [key]: {
                              ...cfg,
                              resetOnActivity: e.target.checked,
                            },
                          })
                        }
                      />
                      Réinitialiser sur activité
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={cfg.minutes}
                      onChange={(e) =>
                        setTimers({
                          ...timers,
                          [key]: {
                            ...cfg,
                            minutes: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-sm font-mono text-end"
                    />
                    <span className="text-xs text-slate-400">min</span>
                    <input
                      type="checkbox"
                      checked={cfg.enabled}
                      onChange={(e) =>
                        setTimers({
                          ...timers,
                          [key]: { ...cfg, enabled: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-[#004E9A]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
