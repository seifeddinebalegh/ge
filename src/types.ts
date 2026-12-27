export type Lang = 'fr' | 'ar';
export type LoginMode = 'badge' | 'kiosk' | 'standard';
export type EtatClasse = 'Validée' | 'Rejetée' | 'Retournée' | 'En cours';

export interface ModeTimerConfig {
  enabled: boolean;
  minutes: number;
  resetOnActivity: boolean;
}

export interface TimerSettings {
  badgeScan: ModeTimerConfig;
  badgeDashboard: ModeTimerConfig;
  kioskLogin: ModeTimerConfig;
  kioskDashboard: ModeTimerConfig;
  standardLogin: ModeTimerConfig;
  standardDashboard: ModeTimerConfig;
  externalGlobal: ModeTimerConfig;
}

export interface AppSettings {
  allowExportCsv: boolean;
  allowPrint: boolean;
  timers: TimerSettings;
}

export interface PublicInfo {
  dataThroughDate: string;
  isSampleDataset: boolean;
  sampleMatricules: string[];
  adminNeedsSetup: boolean;
  adminEnvConfigured: boolean;
  programmerConfigured: boolean;
  programmerNeedsSetup: boolean;
  programmerEnvConfigured: boolean;
  allowExportCsv: boolean;
  allowPrint: boolean;
  timers: TimerSettings;
}

export type PortalShortcutIcon =
  | 'credit-card'
  | 'users'
  | 'globe'
  | 'file-text'
  | 'calendar'
  | 'shield'
  | 'building'
  | 'briefcase'
  | 'laptop'
  | 'database'
  | 'mail'
  | 'phone'
  | 'heart-pulse'
  | 'clipboard'
  | 'printer'
  | 'settings';

export type PortalShortcutColor = 'blue' | 'orange' | 'gold' | 'emerald' | 'slate';

export interface PortalShortcut {
  id: string;
  kind: 'internal-badge' | 'external';
  titleFr: string;
  titleAr: string;
  descriptionFr: string;
  descriptionAr: string;
  url: string;
  icon: PortalShortcutIcon;
  color: PortalShortcutColor;
  order: number;
}

export interface MutuelleRequest {
  id: string;
  adherent: string;
  beneficiaire: string;
  lien: string;
  numeroDossier: string;
  dateSoin: string;
  dateDepot: string;
  dateTraitement: string;
  typePrestation: string;
  montantDemande: number;
  montantRemboursement: number;
  etatOriginal: string;
  etatClasse: EtatClasse;
  motif: string;
}

export interface DashboardSummary {
  totalDemandes: number;
  validees: number;
  rejetees: number;
  retournees: number;
  enCours: number;
  montantDemande: number;
  montantRembourse: number;
  resteACharge: number;
  tauxRemboursement: number;
}

export interface DashboardResponse {
  matricule: string;
  nom: string;
  dataThroughDate: string;
  expiresAt: number;
  durationMs: number;
  autoClose: boolean;
  resetOnActivity: boolean;
  summary: DashboardSummary;
  requests: MutuelleRequest[];
}

export interface LoginResponse {
  token: string;
  matricule: string;
  nom: string;
  expiresAt: number;
  durationMs: number;
  autoClose: boolean;
  resetOnActivity: boolean;
}

export interface BackupMeta {
  exists: boolean;
  sizeBytes: number;
  updatedAt: string | null;
}

export interface AdminFilesResponse {
  isSampleDataset: boolean;
  backupDirName: string;
  settings: AppSettings;
  employees: {
    filename: string;
    exists: boolean;
    sizeBytes: number;
    updatedAt: string | null;
    count: number;
    error: string | null;
    backup: BackupMeta;
  };
  mutuelle: {
    filename: string;
    exists: boolean;
    sizeBytes: number;
    updatedAt: string | null;
    count: number;
    dataThroughDate: string;
    error: string | null;
    backup: BackupMeta;
  };
  badges: {
    filename: string;
    exists: boolean;
    sizeBytes: number;
    updatedAt: string | null;
    count: number;
    badgeCount: number;
    skippedNoMatricule: number;
    error: string | null;
    backup: BackupMeta;
  };
}

export interface AdminAuthResponse {
  token: string;
  role: 'admin' | 'programmer';
  expiresAt: number;
  message?: string;
}
