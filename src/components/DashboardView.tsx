import { useMemo, useState } from 'react';
import {
  Clock,
  Download,
  LogOut,
  Printer,
  Search,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Hourglass,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { COPY, formatCountdown, formatMoney, getEtatLabel } from '../i18n';
import type { DashboardResponse, EtatClasse, Lang } from '../types';

interface DashboardViewProps {
  data: DashboardResponse;
  lang: Lang;
  allowExportCsv: boolean;
  allowPrint: boolean;
  remainingMs: number | null;
  onLogout: () => void;
}

const STATUS_COLORS: Record<EtatClasse, string> = {
  Validée: '#059669',
  'En cours': '#004E9A',
  Retournée: '#D97706',
  Rejetée: '#DC2626',
};

const STATUS_STYLES: Record<EtatClasse, string> = {
  Validée: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'En cours': 'bg-blue-50 text-[#004E9A] border-blue-200',
  Retournée: 'bg-amber-50 text-amber-800 border-amber-200',
  Rejetée: 'bg-red-50 text-red-700 border-red-200',
};

export function DashboardView({
  data,
  lang,
  allowExportCsv,
  allowPrint,
  remainingMs,
  onLogout,
}: DashboardViewProps) {
  const t = COPY[lang];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EtatClasse>('ALL');

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.requests.filter((r) => {
      if (statusFilter !== 'ALL' && r.etatClasse !== statusFilter) return false;
      if (!q) return true;
      return (
        r.numeroDossier.toLowerCase().includes(q) ||
        r.beneficiaire.toLowerCase().includes(q) ||
        r.typePrestation.toLowerCase().includes(q) ||
        r.motif.toLowerCase().includes(q)
      );
    });
  }, [data.requests, search, statusFilter]);

  const statusChartData = useMemo(
    () =>
      [
        {
          name: getEtatLabel('Validée', lang),
          value: data.summary.validees,
          color: STATUS_COLORS.Validée,
        },
        {
          name: getEtatLabel('En cours', lang),
          value: data.summary.enCours,
          color: STATUS_COLORS['En cours'],
        },
        {
          name: getEtatLabel('Retournée', lang),
          value: data.summary.retournees,
          color: STATUS_COLORS.Retournée,
        },
        {
          name: getEtatLabel('Rejetée', lang),
          value: data.summary.rejetees,
          color: STATUS_COLORS.Rejetée,
        },
      ].filter((item) => item.value > 0),
    [data.summary, lang],
  );

  const amountChartData = useMemo(
    () => [
      {
        name: t.montantDemande,
        amount: data.summary.montantDemande,
        fill: '#004E9A',
      },
      {
        name: t.montantRembourse,
        amount: data.summary.montantRembourse,
        fill: '#059669',
      },
      {
        name: t.resteACharge,
        amount: data.summary.resteACharge,
        fill: '#94A3B8',
      },
    ],
    [data.summary, t],
  );

  const handleExportCsv = () => {
    const header = [
      'DOSSIER',
      'DATE_SOIN',
      'DATE_DEPOT',
      'DATE_TRAITEMENT',
      'BENEFICIAIRE',
      'LIEN',
      'PRESTATION',
      'MONTANT_DEMANDE',
      'MONTANT_REMBOURSE',
      'STATUT',
      'MOTIF',
    ];
    const escape = (val: string | number) => {
      const s = String(val ?? '');
      if (/[;"\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const lines = [
      header.join(';'),
      ...filteredRequests.map((r) =>
        [
          r.numeroDossier,
          r.dateSoin,
          r.dateDepot,
          r.dateTraitement,
          r.beneficiaire,
          r.lien,
          r.typePrestation,
          r.montantDemande.toFixed(2),
          r.montantRemboursement.toFixed(2),
          r.etatClasse,
          r.motif,
        ]
          .map(escape)
          .join(';'),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mutuelle_${data.matricule}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-[#1D1D1B]">{data.nom}</h1>
            <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#004E9A]/10 text-[#004E9A]">
              #{data.matricule}
            </span>
          </div>
          {data.dataThroughDate && (
            <p className="text-sm text-slate-500 mt-1">
              {t.dataThrough}{' '}
              <span className="font-mono font-medium text-slate-700">
                {data.dataThroughDate}
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 no-print">
          {data.autoClose && remainingMs !== null && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">
              <Clock className="w-4 h-4" />
              <span>{t.sessionEndsIn}</span>
              <span className="font-mono font-semibold">
                {formatCountdown(remainingMs)}
              </span>
            </div>
          )}
          {allowExportCsv && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t.exportCsv}
            </button>
          )}
          {allowPrint && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {t.print}
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D1D1B] px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {t.logout}
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <p className="text-xs font-medium text-slate-500">{t.totalDemandes}</p>
          <p className="text-2xl font-bold font-mono text-[#1D1D1B] mt-1">
            {data.summary.totalDemandes}
          </p>
          <div className="flex flex-wrap gap-2 mt-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {data.summary.validees}
            </span>
            <span className="inline-flex items-center gap-1 text-[#004E9A]">
              <Hourglass className="w-3.5 h-3.5" />
              {data.summary.enCours}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-700">
              <RotateCcw className="w-3.5 h-3.5" />
              {data.summary.retournees}
            </span>
            <span className="inline-flex items-center gap-1 text-red-700">
              <XCircle className="w-3.5 h-3.5" />
              {data.summary.rejetees}
            </span>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <p className="text-xs font-medium text-slate-500">{t.montantDemande}</p>
          <p className="text-2xl font-bold font-mono text-[#1D1D1B] mt-1">
            {formatMoney(data.summary.montantDemande)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <p className="text-xs font-medium text-slate-500">
            {t.montantRembourse}
          </p>
          <p className="text-2xl font-bold font-mono text-emerald-700 mt-1">
            {formatMoney(data.summary.montantRembourse)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {t.tauxRemboursement}:{' '}
            <span className="font-mono font-semibold text-emerald-700">
              {data.summary.tauxRemboursement}%
            </span>
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
          <p className="text-xs font-medium text-slate-500">{t.resteACharge}</p>
          <p className="text-2xl font-bold font-mono text-slate-700 mt-1">
            {formatMoney(data.summary.resteACharge)}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h2 className="text-sm font-semibold text-[#1D1D1B] mb-4">
            {t.chartStatus}
          </h2>
          {statusChartData.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {statusChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-slate-400 py-16 text-center">—</p>
          )}
          <div className="flex flex-wrap justify-center gap-4 mt-2 text-xs">
            {statusChartData.map((item) => (
              <span key={item.name} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-slate-600">{item.name}</span>
                <span className="font-mono font-semibold">{item.value}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h2 className="text-sm font-semibold text-[#1D1D1B] mb-4">
            {t.chartAmounts}
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={amountChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(val) => formatMoney(Number(val))} />
                <Bar dataKey="amount" radius={[8, 8, 0, 0]}>
                  {amountChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-semibold text-[#1D1D1B]">
            {t.requestsTitle}{' '}
            <span className="font-mono text-xs text-slate-400">
              ({filteredRequests.length})
            </span>
          </h2>
          <div className="flex flex-wrap gap-2 no-print">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="rounded-xl border border-slate-200 bg-slate-50 ps-9 pe-3 py-1.5 text-sm outline-none focus:border-[#004E9A] focus:bg-white w-64"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | EtatClasse)
              }
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm outline-none focus:border-[#004E9A]"
            >
              <option value="ALL">{t.allStatuses}</option>
              <option value="Validée">{getEtatLabel('Validée', lang)}</option>
              <option value="En cours">{getEtatLabel('En cours', lang)}</option>
              <option value="Retournée">{getEtatLabel('Retournée', lang)}</option>
              <option value="Rejetée">{getEtatLabel('Rejetée', lang)}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t.colDossier}</th>
                <th className="px-4 py-3 text-start font-medium">{t.colDateSoin}</th>
                <th className="px-4 py-3 text-start font-medium">{t.colBenef}</th>
                <th className="px-4 py-3 text-start font-medium">{t.colType}</th>
                <th className="px-4 py-3 text-end font-medium">{t.colDemande}</th>
                <th className="px-4 py-3 text-end font-medium">{t.colRemb}</th>
                <th className="px-4 py-3 text-start font-medium">{t.colStatut}</th>
                <th className="px-4 py-3 text-start font-medium">{t.colMotif}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-slate-400"
                  >
                    {t.noRequests}
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                      {req.numeroDossier}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {req.dateSoin || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">
                        {req.beneficiaire}
                      </div>
                      <div className="text-xs text-slate-400">{req.lien}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {req.typePrestation}
                    </td>
                    <td className="px-4 py-3 text-end font-mono text-slate-800 whitespace-nowrap">
                      {formatMoney(req.montantDemande)}
                    </td>
                    <td className="px-4 py-3 text-end font-mono font-medium text-emerald-700 whitespace-nowrap">
                      {formatMoney(req.montantRemboursement)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_STYLES[req.etatClasse]}`}
                      >
                        {getEtatLabel(req.etatClasse, lang)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 max-w-[200px]">
                      {req.motif || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
