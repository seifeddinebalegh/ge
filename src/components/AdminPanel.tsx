import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Download,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { apiJson, downloadProtectedFile } from '../api';
import type {
  AdminAuthResponse,
  AdminFilesResponse,
  PublicInfo,
} from '../types';

interface AdminPanelProps {
  publicInfo: PublicInfo | null;
  onClose: () => void;
  onPublicInfoChanged: () => void;
}

export function AdminPanel({
  publicInfo,
  onClose,
  onPublicInfoChanged,
}: AdminPanelProps) {
  const [token, setToken] = useState<string | null>(null);
  const [role, setRole] = useState<'admin' | 'programmer' | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filesInfo, setFilesInfo] = useState<AdminFilesResponse | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const loadFiles = useCallback(async (authToken: string) => {
    const info = await apiJson<AdminFilesResponse>(
      '/api/admin/files',
      {},
      authToken,
    );
    setFilesInfo(info);
  }, []);

  useEffect(() => {
    if (token) {
      loadFiles(token).catch((err) => setError(err.message));
    }
  }, [token, loadFiles]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const endpoint = publicInfo?.adminNeedsSetup
        ? '/api/admin/claim'
        : '/api/admin/login';
      const res = await apiJson<AdminAuthResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setToken(res.token);
      setRole(res.role);
      setPassword('');
      if (res.message) setMessage(res.message);
      onPublicInfoChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’authentification.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (
    kind: 'employees' | 'mutuelle' | 'badges',
    file: File | undefined,
  ) => {
    if (!file || !token) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiJson<{ message: string }>(
        `/api/admin/upload/${kind}`,
        { method: 'POST', body: fd },
        token,
      );
      setMessage(res.message);
      await loadFiles(token);
      onPublicInfoChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de l’import.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSetting = async (
    key: 'allowExportCsv' | 'allowPrint',
    value: boolean,
  ) => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ message: string }>(
        '/api/admin/settings',
        { method: 'POST', body: JSON.stringify({ [key]: value }) },
        token,
      );
      setMessage(res.message);
      await loadFiles(token);
      onPublicInfoChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de sauvegarde.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiJson<{ message: string }>(
        '/api/admin/restore-backup',
        { method: 'POST' },
        token,
      );
      setMessage(res.message);
      await loadFiles(token);
      onPublicInfoChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aucune sauvegarde.');
    } finally {
      setBusy(false);
    }
  };

  const handleReloadCache = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiJson<{ message: string }>(
        '/api/admin/reload',
        { method: 'POST' },
        token,
      );
      setMessage(res.message);
      await loadFiles(token);
      onPublicInfoChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiJson<{ message: string }>(
        '/api/admin/change-password',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        },
        token,
      );
      setMessage(res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await apiJson('/api/admin/logout', { method: 'POST' }, token).catch(
        () => {},
      );
    }
    setToken(null);
    onClose();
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
          <div className="w-10 h-10 rounded-xl bg-[#004E9A]/10 text-[#004E9A] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#1D1D1B]">
              Administration RH
            </h1>
            <p className="text-xs text-slate-500">
              {publicInfo?.adminNeedsSetup
                ? 'Configuration initiale du mot de passe administrateur (8 caractères min.)'
                : 'Connectez-vous pour gérer EMPLOYES.xlsx, MUTUELLE.csv et BADGE.csv.'}
            </p>
          </div>
        </div>
        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {publicInfo?.adminNeedsSetup
                ? 'Nouveau mot de passe administrateur'
                : 'Mot de passe administrateur'}
            </label>
            <input
              type="password"
              required
              minLength={publicInfo?.adminNeedsSetup ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#004E9A]"
            />
          </div>
          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#004E9A] text-white py-2.5 text-sm font-semibold hover:bg-[#003A73] disabled:opacity-60 cursor-pointer"
          >
            {busy
              ? 'Vérification...'
              : publicInfo?.adminNeedsSetup
                ? 'Configurer et ouvrir'
                : 'Accéder à l’administration'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-5">
        <div>
          <h1 className="text-lg font-bold text-[#1D1D1B]">
            Administration RH · Gestion des fichiers
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Rôle : <span className="font-mono font-semibold">{role}</span>
            {filesInfo?.isSampleDataset && ' · Jeu de démonstration actif'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleReloadCache}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Actualiser cache
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRestoreBackup}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Restaurer sauvegarde
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D1D1B] text-white px-3.5 py-2 text-sm font-medium hover:bg-slate-800 cursor-pointer"
          >
            Quitter
          </button>
        </div>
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

      {filesInfo && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Employees */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-semibold text-[#1D1D1B]">EMPLOYES.xlsx</h2>
            <p className="text-sm text-slate-600">
              Salariés indexés :{' '}
              <span className="font-mono font-semibold">
                {filesInfo.employees.count}
              </span>
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#004E9A] text-white px-3 py-2 text-xs font-medium hover:bg-[#003A73] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Importer .xlsx
                <input
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(e) => handleUpload('employees', e.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  downloadProtectedFile(
                    '/api/admin/template/employees',
                    token,
                    'MODELE_EMPLOYES.xlsx',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Modèle
              </button>
            </div>
          </div>

          {/* Mutuelle */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-semibold text-[#1D1D1B]">MUTUELLE.csv</h2>
            <p className="text-sm text-slate-600">
              Demandes :{' '}
              <span className="font-mono font-semibold">
                {filesInfo.mutuelle.count}
              </span>
            </p>
            {filesInfo.mutuelle.dataThroughDate && (
              <p className="text-xs text-slate-500">
                À jour au {filesInfo.mutuelle.dataThroughDate}
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#004E9A] text-white px-3 py-2 text-xs font-medium hover:bg-[#003A73] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Importer .csv
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => handleUpload('mutuelle', e.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  downloadProtectedFile(
                    '/api/admin/template/mutuelle',
                    token,
                    'MODELE_MUTUELLE.csv',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Modèle
              </button>
            </div>
          </div>

          {/* Badges */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-semibold text-[#1D1D1B]">BADGE.csv</h2>
            <p className="text-sm text-slate-600">
              Badges :{' '}
              <span className="font-mono font-semibold">
                {filesInfo.badges.badgeCount}
              </span>{' '}
              ({filesInfo.badges.count} salariés)
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#004E9A] text-white px-3 py-2 text-xs font-medium hover:bg-[#003A73] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Importer .csv
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={(e) => handleUpload('badges', e.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  downloadProtectedFile(
                    '/api/admin/template/badges',
                    token,
                    'MODELE_BADGE.csv',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Modèle
              </button>
            </div>
          </div>
        </div>
      )}

      {filesInfo && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-semibold text-[#1D1D1B]">
              Options d’affichage salarié
            </h2>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <span className="text-sm text-slate-700">
                Autoriser l’export CSV depuis le tableau de bord
              </span>
              <input
                type="checkbox"
                checked={filesInfo.settings.allowExportCsv}
                onChange={(e) =>
                  handleToggleSetting('allowExportCsv', e.target.checked)
                }
                className="w-4 h-4 accent-[#004E9A]"
              />
            </label>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <span className="text-sm text-slate-700">
                Autoriser l’impression du relevé
              </span>
              <input
                type="checkbox"
                checked={filesInfo.settings.allowPrint}
                onChange={(e) =>
                  handleToggleSetting('allowPrint', e.target.checked)
                }
                className="w-4 h-4 accent-[#004E9A]"
              />
            </label>
          </div>

          {!publicInfo?.adminEnvConfigured && (
            <form
              onSubmit={handleChangePassword}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-500" />
                <h2 className="font-semibold text-[#1D1D1B]">
                  {role === 'programmer'
                    ? 'Réinitialiser le mot de passe admin RH'
                    : 'Modifier le mot de passe admin RH'}
                </h2>
              </div>
              {role !== 'programmer' && (
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Mot de passe actuel"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#004E9A]"
                />
              )}
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nouveau mot de passe (min. 8 caractères)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#004E9A]"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#004E9A] text-white px-4 py-2 text-sm font-medium hover:bg-[#003A73] cursor-pointer"
              >
                Mettre à jour
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
