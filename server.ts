import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  CachedFileLoader,
  buildSampleBadgeCsv,
  loadBadgeFile,
  loadEmployeesFile,
  loadMutuelleFile,
  lookupEmployeeByMatricule,
  normalizeBadgeCode,
  normalizeMatricule,
  normalizeText,
  parseBadgeCsvBuffer,
  parseEmployeesXlsxBuffer,
  parseMutuelleCsvBuffer,
  resolveBadgeEntry,
} from './server/dataParsers.ts';
import { BackupManager } from './server/backupManager.ts';
import {
  SAMPLE_EMPLOYEES,
  buildEmployeesXlsxBuffer,
  buildSampleMutuelleCsv,
  ensureSampleData,
} from './server/seedSampleData.ts';

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const p = Number(args[i + 1]);
      if (Number.isInteger(p) && p > 0) return p;
    }
    if (args[i].startsWith('--port=')) {
      const p = Number(args[i].split('=')[1]);
      if (Number.isInteger(p) && p > 0) return p;
    }
  }
  if (process.env.NODE_ENV === 'production' && process.env.PORT) {
    const p = Number(process.env.PORT);
    if (Number.isInteger(p) && p > 0) return p;
  }
  return 3000;
}

const PORT = resolveServerPort();
const RAW_DATA_DIR = process.env.DATA_DIR || 'Data';
const DATA_DIR = path.resolve(process.cwd(), RAW_DATA_DIR);
const RAW_BACKUP_DIR = process.env.BACKUP_DIR || 'Mutuelle_Backup';
const BACKUP_DIR = path.resolve(process.cwd(), RAW_BACKUP_DIR);
const EMPLOYEES_FILE = 'EMPLOYES.xlsx';
const MUTUELLE_FILE = 'MUTUELLE.csv';
const BADGE_FILE = 'BADGE.csv';
const EMPLOYEES_PATH = path.resolve(DATA_DIR, EMPLOYEES_FILE);
const MUTUELLE_PATH = path.resolve(DATA_DIR, MUTUELLE_FILE);
const BADGE_PATH = path.resolve(DATA_DIR, BADGE_FILE);
const SAMPLE_MARKER_PATH = path.resolve(DATA_DIR, '.sample-dataset');
const ADMIN_AUTH_PATH = path.resolve(DATA_DIR, '.admin-auth.json');
const PROGRAMMER_AUTH_PATH = path.resolve(DATA_DIR, '.programmer-auth.json');
const SETTINGS_PATH = path.resolve(DATA_DIR, '.app-settings.json');
const SHORTCUTS_PATH = path.resolve(DATA_DIR, '.portal-shortcuts.json');
const backupManager = new BackupManager(DATA_DIR, BACKUP_DIR);

const SESSION_DURATION_MS = 10 * 60 * 1000; // Fixed 10 minutes (kiosk matricule)
const BADGE_SESSION_DURATION_MS = 5 * 60 * 1000; // Fixed 5 minutes (badge mode)
const STANDARD_SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12h server TTL (no client timer/auto-close)
const ADMIN_SESSION_DURATION_MS = 15 * 60 * 1000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_SHORTCUTS = 20;

function assertInsideDataDir(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  const baseWithSep = DATA_DIR.endsWith(path.sep)
    ? DATA_DIR
    : DATA_DIR + path.sep;
  if (!resolved.startsWith(baseWithSep)) {
    throw new Error('Chemin de fichier interdit.');
  }
  return resolved;
}

interface EmployeeSession {
  token: string;
  matricule: string;
  employeeName: string;
  durationMs: number;
  autoClose: boolean;
  resetOnActivity: boolean;
  createdAt: number;
  expiresAt: number;
}

interface AdminSession {
  token: string;
  role: 'admin' | 'programmer';
  createdAt: number;
  expiresAt: number;
}

interface AdminAuthStore {
  salt: string;
  hash: string;
}

interface ModeTimerConfig {
  enabled: boolean;
  minutes: number;
  resetOnActivity: boolean;
}

interface TimerSettings {
  badgeScan: ModeTimerConfig;
  badgeDashboard: ModeTimerConfig;
  kioskLogin: ModeTimerConfig;
  kioskDashboard: ModeTimerConfig;
  standardLogin: ModeTimerConfig;
  standardDashboard: ModeTimerConfig;
  externalGlobal: ModeTimerConfig;
}

const DEFAULT_TIMER_SETTINGS: TimerSettings = {
  badgeScan: { enabled: true, minutes: 5, resetOnActivity: true },
  badgeDashboard: { enabled: true, minutes: 5, resetOnActivity: false },
  kioskLogin: { enabled: true, minutes: 5, resetOnActivity: true },
  kioskDashboard: { enabled: true, minutes: 10, resetOnActivity: false },
  standardLogin: { enabled: false, minutes: 5, resetOnActivity: true },
  standardDashboard: { enabled: false, minutes: 10, resetOnActivity: false },
  externalGlobal: { enabled: true, minutes: 5, resetOnActivity: true },
};

interface AppSettings {
  allowExportCsv: boolean;
  allowPrint: boolean;
  timers: TimerSettings;
}

const DEFAULT_APP_SETTINGS: AppSettings = {
  allowExportCsv: true,
  allowPrint: true,
  timers: DEFAULT_TIMER_SETTINGS,
};

type PortalShortcutIcon =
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

type PortalShortcutColor = 'blue' | 'orange' | 'gold' | 'emerald' | 'slate';

interface PortalShortcut {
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

const VALID_SHORTCUT_ICONS = new Set<PortalShortcutIcon>([
  'credit-card',
  'users',
  'globe',
  'file-text',
  'calendar',
  'shield',
  'building',
  'briefcase',
  'laptop',
  'database',
  'mail',
  'phone',
  'heart-pulse',
  'clipboard',
  'printer',
  'settings',
]);

const VALID_SHORTCUT_COLORS = new Set<PortalShortcutColor>([
  'blue',
  'orange',
  'gold',
  'emerald',
  'slate',
]);

const DEFAULT_SHORTCUTS: PortalShortcut[] = [
  {
    id: 'mutuelle-badge',
    kind: 'internal-badge',
    titleFr: 'Mutuelle · Mode badge',
    titleAr: 'التعاضدية · وضع البطاقة',
    descriptionFr:
      'Consultez vos demandes et remboursements mutuelle avec votre carte professionnelle.',
    descriptionAr:
      'اطلع على مطالب وتعويضات التعاضدية باستخدام بطاقتك المهنية.',
    url: '',
    icon: 'credit-card',
    color: 'blue',
    order: 0,
  },
  {
    id: 'plateforme-rh',
    kind: 'external',
    titleFr: 'Plateforme RH',
    titleAr: 'منصة الموارد البشرية',
    descriptionFr:
      'Accédez au portail interne des ressources humaines (congés, attestations et demandes).',
    descriptionAr:
      'ادخل إلى البوابة الداخلية للموارد البشرية (العطل، الشهادات والمطالب).',
    url: 'http://192.168.0.55:8080',
    icon: 'users',
    color: 'orange',
    order: 1,
  },
];

function sanitizeShortcutUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `http://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function readPortalShortcuts(): Promise<PortalShortcut[]> {
  try {
    const raw = await fs.readFile(assertInsideDataDir(SHORTCUTS_PATH), 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_SHORTCUTS];
    const items = parsed
      .filter((x): x is PortalShortcut => Boolean(x && typeof x.id === 'string'))
      .map((item, idx): PortalShortcut => ({
        id: item.id,
        kind:
          item.kind === 'internal-badge' ? 'internal-badge' : 'external',
        titleFr: String(item.titleFr || '').slice(0, 80),
        titleAr: String(item.titleAr || item.titleFr || '').slice(0, 80),
        descriptionFr: String(item.descriptionFr || '').slice(0, 200),
        descriptionAr: String(item.descriptionAr || item.descriptionFr || '').slice(
          0,
          200,
        ),
        url:
          item.kind === 'internal-badge'
            ? ''
            : sanitizeShortcutUrl(item.url) || '',
        icon: VALID_SHORTCUT_ICONS.has(item.icon) ? item.icon : 'globe',
        color: VALID_SHORTCUT_COLORS.has(item.color) ? item.color : 'blue',
        order: typeof item.order === 'number' ? item.order : idx,
      }))
      .filter((item) => item.kind === 'internal-badge' || Boolean(item.url))
      .sort((a, b) => a.order - b.order);

    if (!items.some((i) => i.kind === 'internal-badge')) {
      items.unshift({ ...DEFAULT_SHORTCUTS[0] });
    }
    return items;
  } catch {
    return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  }
}

async function writePortalShortcuts(
  shortcuts: PortalShortcut[],
): Promise<PortalShortcut[]> {
  const normalized = shortcuts
    .map((s, idx) => ({ ...s, order: idx }))
    .slice(0, MAX_SHORTCUTS);
  await fs.mkdir(DATA_DIR, { recursive: true });
  const safePath = assertInsideDataDir(SHORTCUTS_PATH);
  const tmpPath = assertInsideDataDir(`${SHORTCUTS_PATH}.tmp`);
  await fs.writeFile(tmpPath, JSON.stringify(normalized, null, 2), 'utf8');
  await fs.rename(tmpPath, safePath);
  return normalized;
}

const employeeSessions = new Map<string, EmployeeSession>();
const adminSessions = new Map<string, AdminSession>();

const employeeCache = new CachedFileLoader(loadEmployeesFile);
const mutuelleCache = new CachedFileLoader(loadMutuelleFile);
const badgeCache = new CachedFileLoader(loadBadgeFile);

// Basic in-memory login rate limiting per IP to protect 4-digit matricule access
const loginAttempts = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 20;

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const history = (loginAttempts.get(key) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS,
  );
  if (history.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    loginAttempts.set(key, history);
    return false;
  }
  history.push(now);
  loginAttempts.set(key, history);
  return true;
}

// Cleanup expired sessions periodically
setInterval(() => {
  const now = Date.now();
  for (const [token, sess] of employeeSessions.entries()) {
    if (now >= sess.expiresAt) employeeSessions.delete(token);
  }
  for (const [token, sess] of adminSessions.entries()) {
    if (now >= sess.expiresAt) adminSessions.delete(token);
  }
}, 60_000).unref();

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 32 ? token : null;
}

function setNoCache(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password: string, saltHex?: string): AdminAuthStore {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

async function readClaimedAdminAuth(): Promise<AdminAuthStore | null> {
  try {
    const raw = await fs.readFile(assertInsideDataDir(ADMIN_AUTH_PATH), 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminAuthStore>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
    return null;
  } catch {
    return null;
  }
}

async function readClaimedProgrammerAuth(): Promise<AdminAuthStore | null> {
  try {
    const raw = await fs.readFile(
      assertInsideDataDir(PROGRAMMER_AUTH_PATH),
      'utf8',
    );
    const parsed = JSON.parse(raw) as Partial<AdminAuthStore>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
    return null;
  } catch {
    return null;
  }
}

function isProgrammerEnvConfigured(): boolean {
  return (process.env.PROGRAMMER_PASSCODE || '').trim().length > 0;
}

async function getProgrammerAuthStatus(): Promise<{
  envConfigured: boolean;
  claimed: boolean;
  needsSetup: boolean;
}> {
  if (isProgrammerEnvConfigured()) {
    return { envConfigured: true, claimed: true, needsSetup: false };
  }
  const claimedStore = await readClaimedProgrammerAuth();
  return {
    envConfigured: false,
    claimed: Boolean(claimedStore),
    needsSetup: !claimedStore,
  };
}

async function verifyProgrammerPasscode(input: string): Promise<boolean> {
  const progPass = (process.env.PROGRAMMER_PASSCODE || '').trim();
  if (progPass.length > 0) {
    return safeEqualString(input, progPass);
  }
  const claimedStore = await readClaimedProgrammerAuth();
  if (!claimedStore) return false;
  const candidate = hashPassword(input, claimedStore.salt);
  return safeEqualString(candidate.hash, claimedStore.hash);
}

async function getAdminAuthStatus(): Promise<{
  envConfigured: boolean;
  claimed: boolean;
  needsSetup: boolean;
  programmerConfigured: boolean;
  programmerNeedsSetup: boolean;
  programmerEnvConfigured: boolean;
}> {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  const progStatus = await getProgrammerAuthStatus();
  if (envPass.length > 0) {
    return {
      envConfigured: true,
      claimed: true,
      needsSetup: false,
      programmerConfigured: progStatus.claimed,
      programmerNeedsSetup: progStatus.needsSetup,
      programmerEnvConfigured: progStatus.envConfigured,
    };
  }
  const claimedStore = await readClaimedAdminAuth();
  return {
    envConfigured: false,
    claimed: Boolean(claimedStore),
    needsSetup: !claimedStore,
    programmerConfigured: progStatus.claimed,
    programmerNeedsSetup: progStatus.needsSetup,
    programmerEnvConfigured: progStatus.envConfigured,
  };
}

async function verifyAdminPasscode(input: string): Promise<boolean> {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    return safeEqualString(input, envPass);
  }
  const claimedStore = await readClaimedAdminAuth();
  if (!claimedStore) return false;
  const candidate = hashPassword(input, claimedStore.salt);
  return safeEqualString(candidate.hash, claimedStore.hash);
}

async function verifyAdminOrProgrammer(
  input: string,
): Promise<'admin' | 'programmer' | null> {
  if (await verifyProgrammerPasscode(input)) {
    return 'programmer';
  }
  if (await verifyAdminPasscode(input)) {
    return 'admin';
  }
  return null;
}

async function isSampleDataset(): Promise<boolean> {
  try {
    await fs.access(assertInsideDataDir(SAMPLE_MARKER_PATH));
    return true;
  } catch {
    return false;
  }
}

function normalizeTimerEntry(
  raw: unknown,
  fallback: ModeTimerConfig,
): ModeTimerConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Record<string, unknown>;
  const enabled =
    typeof obj.enabled === 'boolean' ? obj.enabled : fallback.enabled;
  const num = Number(obj.minutes);
  const minutes = Number.isFinite(num)
    ? Math.min(120, Math.max(1, Math.round(num)))
    : fallback.minutes;
  const resetOnActivity =
    typeof obj.resetOnActivity === 'boolean'
      ? obj.resetOnActivity
      : fallback.resetOnActivity;
  return { enabled, minutes, resetOnActivity };
}

function normalizeTimerSettings(raw: unknown): TimerSettings {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    badgeScan: normalizeTimerEntry(obj.badgeScan, DEFAULT_TIMER_SETTINGS.badgeScan),
    badgeDashboard: normalizeTimerEntry(
      obj.badgeDashboard,
      DEFAULT_TIMER_SETTINGS.badgeDashboard,
    ),
    kioskLogin: normalizeTimerEntry(
      obj.kioskLogin,
      DEFAULT_TIMER_SETTINGS.kioskLogin,
    ),
    kioskDashboard: normalizeTimerEntry(
      obj.kioskDashboard,
      DEFAULT_TIMER_SETTINGS.kioskDashboard,
    ),
    standardLogin: normalizeTimerEntry(
      obj.standardLogin,
      DEFAULT_TIMER_SETTINGS.standardLogin,
    ),
    standardDashboard: normalizeTimerEntry(
      obj.standardDashboard,
      DEFAULT_TIMER_SETTINGS.standardDashboard,
    ),
    externalGlobal: normalizeTimerEntry(
      obj.externalGlobal,
      DEFAULT_TIMER_SETTINGS.externalGlobal,
    ),
  };
}

async function readAppSettings(): Promise<AppSettings> {
  try {
    const raw = await fs.readFile(assertInsideDataDir(SETTINGS_PATH), 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      allowExportCsv:
        typeof parsed.allowExportCsv === 'boolean'
          ? parsed.allowExportCsv
          : DEFAULT_APP_SETTINGS.allowExportCsv,
      allowPrint:
        typeof parsed.allowPrint === 'boolean'
          ? parsed.allowPrint
          : DEFAULT_APP_SETTINGS.allowPrint,
      timers: normalizeTimerSettings(parsed.timers),
    };
  } catch {
    return {
      allowExportCsv: DEFAULT_APP_SETTINGS.allowExportCsv,
      allowPrint: DEFAULT_APP_SETTINGS.allowPrint,
      timers: normalizeTimerSettings(null),
    };
  }
}

async function writeAppSettings(settings: AppSettings): Promise<AppSettings> {
  const normalized: AppSettings = {
    allowExportCsv: Boolean(settings.allowExportCsv),
    allowPrint: Boolean(settings.allowPrint),
    timers: normalizeTimerSettings(settings.timers),
  };
  await fs.mkdir(DATA_DIR, { recursive: true });
  const safePath = assertInsideDataDir(SETTINGS_PATH);
  const tmpPath = assertInsideDataDir(`${SETTINGS_PATH}.tmp`);
  await fs.writeFile(tmpPath, JSON.stringify(normalized, null, 2), 'utf8');
  await fs.rename(tmpPath, safePath);
  return normalized;
}

function requireEmployeeAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  setNoCache(res);
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ message: 'Session expirée. Veuillez vous reconnecter.' });
    return;
  }
  const sess = employeeSessions.get(token);
  if (!sess || Date.now() >= sess.expiresAt) {
    if (sess) employeeSessions.delete(token);
    res.status(401).json({ message: 'Session expirée. Veuillez vous reconnecter.' });
    return;
  }
  (req as Request & { employeeSession: EmployeeSession }).employeeSession = sess;
  next();
}

function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  setNoCache(res);
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ message: 'Authentification administrateur requise.' });
    return;
  }
  const sess = adminSessions.get(token);
  if (!sess || Date.now() >= sess.expiresAt) {
    if (sess) adminSessions.delete(token);
    res.status(401).json({ message: 'Session administrateur expirée.' });
    return;
  }
  (req as Request & { adminSession: AdminSession }).adminSession = sess;
  next();
}

function requireProgrammerAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  setNoCache(res);
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ message: 'Authentification programmateur requise.' });
    return;
  }
  const sess = adminSessions.get(token);
  if (!sess || Date.now() >= sess.expiresAt) {
    if (sess) adminSessions.delete(token);
    res.status(401).json({ message: 'Session programmateur expirée.' });
    return;
  }
  if (sess.role !== 'programmer') {
    res.status(403).json({
      message: 'Accès réservé uniquement au mot de passe programmateur.',
    });
    return;
  }
  (req as Request & { adminSession: AdminSession }).adminSession = sess;
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

async function getValidEmployees() {
  const safePath = assertInsideDataDir(EMPLOYEES_PATH);
  const restoredMissing = await backupManager.restoreIfMissing(EMPLOYEES_FILE);
  if (restoredMissing) employeeCache.invalidate();

  try {
    const dir = await employeeCache.get(safePath);
    // Refresh backup copy silently if newer/valid
    await backupManager.saveBackupFromFile(EMPLOYEES_FILE).catch(() => {});
    return dir;
  } catch (err) {
    const restoredCorrupt = await backupManager.restoreForce(EMPLOYEES_FILE);
    if (restoredCorrupt) {
      employeeCache.invalidate();
      return employeeCache.get(safePath);
    }
    throw err;
  }
}

async function getValidMutuelle() {
  const safePath = assertInsideDataDir(MUTUELLE_PATH);
  const restoredMissing = await backupManager.restoreIfMissing(MUTUELLE_FILE);
  if (restoredMissing) mutuelleCache.invalidate();

  try {
    const csv = await mutuelleCache.get(safePath);
    await backupManager.saveBackupFromFile(MUTUELLE_FILE).catch(() => {});
    return csv;
  } catch (err) {
    const restoredCorrupt = await backupManager.restoreForce(MUTUELLE_FILE);
    if (restoredCorrupt) {
      mutuelleCache.invalidate();
      return mutuelleCache.get(safePath);
    }
    throw err;
  }
}

async function getValidBadges() {
  const safePath = assertInsideDataDir(BADGE_PATH);
  const restoredMissing = await backupManager.restoreIfMissing(BADGE_FILE);
  if (restoredMissing) badgeCache.invalidate();

  try {
    const dir = await badgeCache.get(safePath);
    await backupManager.saveBackupFromFile(BADGE_FILE).catch(() => {});
    return dir;
  } catch (err) {
    const restoredCorrupt = await backupManager.restoreForce(BADGE_FILE);
    if (restoredCorrupt) {
      badgeCache.invalidate();
      return badgeCache.get(safePath);
    }
    throw err;
  }
}

async function badgeFileExists(): Promise<boolean> {
  try {
    await fs.access(assertInsideDataDir(BADGE_PATH));
    return true;
  } catch {
    return false;
  }
}

async function buildApp() {
  // Always try restoring real backups BEFORE seeding sample data
  await backupManager.restoreIfMissing(EMPLOYEES_FILE);
  await backupManager.restoreIfMissing(MUTUELLE_FILE);
  await backupManager.restoreIfMissing(BADGE_FILE);
  await ensureSampleData(DATA_DIR);

  // Create initial verified backup snapshots if valid
  await getValidEmployees().catch(() => {});
  await getValidMutuelle().catch(() => {});
  await getValidBadges().catch(() => {});

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      app: 'GE - MON ESPACE MUTUELLE WEB',
    });
  });

  app.get('/api/public-info', async (_req, res) => {
    setNoCache(res);
    const sample = await isSampleDataset();
    const adminStatus = await getAdminAuthStatus();
    const settings = await readAppSettings();
    let dataThroughDate = '';
    try {
      const csv = await getValidMutuelle();
      dataThroughDate = csv.dataThroughDate;
    } catch {
      dataThroughDate = '';
    }
    res.json({
      dataThroughDate,
      isSampleDataset: sample,
      sampleMatricules: sample ? SAMPLE_EMPLOYEES.map((e) => e.matricule) : [],
      adminNeedsSetup: adminStatus.needsSetup,
      adminEnvConfigured: adminStatus.envConfigured,
      programmerConfigured: adminStatus.programmerConfigured,
      programmerNeedsSetup: adminStatus.programmerNeedsSetup,
      programmerEnvConfigured: adminStatus.programmerEnvConfigured,
      allowExportCsv: settings.allowExportCsv,
      allowPrint: settings.allowPrint,
      timers: settings.timers,
    });
  });

  app.get('/api/portal/shortcuts', async (_req, res) => {
    setNoCache(res);
    const shortcuts = await readPortalShortcuts();
    res.json({ shortcuts });
  });

  app.post('/api/login', async (req, res) => {
    setNoCache(res);
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(`login:${ip}`)) {
      res.status(429).json({
        message: 'Trop de tentatives. Veuillez patienter quelques minutes.',
      });
      return;
    }

    const rawMode = req.body?.mode;
    const loginMode =
      rawMode === 'badge'
        ? 'badge'
        : rawMode === 'kiosk'
          ? 'kiosk'
          : 'standard';

    const rawMatricule =
      typeof req.body?.matricule === 'string' ? req.body.matricule : '';
    const rawBadge = typeof req.body?.badge === 'string' ? req.body.badge : '';

    try {
      const employees = await getValidEmployees();
      let resolvedEmployee: { matricule: string; name: string } | null = null;

      if (loginMode === 'badge' || rawBadge.trim().length > 0) {
        const scannedBadge = normalizeBadgeCode(rawBadge || rawMatricule);
        if (scannedBadge.length < 3) {
          res.status(400).json({
            message: 'Badge invalide ou illisible.',
          });
          return;
        }

        const hasBadgeFile = await badgeFileExists();
        if (hasBadgeFile) {
          const badgeDir = await getValidBadges();
          const entry = resolveBadgeEntry(badgeDir, scannedBadge);
          if (!entry) {
            res.status(401).json({
              message: 'Badge non reconnu. Vérifiez le fichier BADGE.csv.',
            });
            return;
          }
          resolvedEmployee = lookupEmployeeByMatricule(
            employees.byMatricule,
            entry.matricule,
          );
          if (!resolvedEmployee) {
            res.status(401).json({
              message: `Badge reconnu (${entry.matricule}), mais salarié introuvable dans EMPLOYES.xlsx.`,
            });
            return;
          }
        } else {
          const fallbackMat = normalizeMatricule(scannedBadge);
          if (!/^\d{4}$/.test(fallbackMat)) {
            res.status(401).json({
              message:
                'Aucun fichier BADGE.csv importé. Veuillez l’ajouter depuis l’administration RH.',
            });
            return;
          }
          resolvedEmployee = lookupEmployeeByMatricule(
            employees.byMatricule,
            fallbackMat,
          );
          if (!resolvedEmployee) {
            res.status(401).json({
              message: 'Matricule introuvable. Vérifiez votre saisie.',
            });
            return;
          }
        }
      } else {
        const matricule = normalizeMatricule(rawMatricule);
        if (!/^\d{4}$/.test(matricule)) {
          res.status(400).json({
            message: 'Veuillez saisir un matricule composé de 4 chiffres.',
          });
          return;
        }

        resolvedEmployee = lookupEmployeeByMatricule(
          employees.byMatricule,
          matricule,
        );
        if (!resolvedEmployee) {
          res.status(401).json({
            message: 'Matricule introuvable. Vérifiez votre saisie.',
          });
          return;
        }
      }

      const matricule = resolvedEmployee.matricule;
      const employeeName = resolvedEmployee.name;

      const settings = await readAppSettings();
      const dashTimer =
        loginMode === 'badge'
          ? settings.timers.badgeDashboard
          : loginMode === 'kiosk'
            ? settings.timers.kioskDashboard
            : settings.timers.standardDashboard;

      const token = crypto.randomBytes(32).toString('hex');
      const now = Date.now();
      const autoClose = dashTimer.enabled;
      const resetOnActivity = Boolean(dashTimer.resetOnActivity);
      const durationMs = autoClose
        ? dashTimer.minutes * 60 * 1000
        : STANDARD_SESSION_DURATION_MS;
      const expiresAt = now + durationMs;
      employeeSessions.set(token, {
        token,
        matricule,
        employeeName,
        durationMs,
        autoClose,
        resetOnActivity,
        createdAt: now,
        expiresAt,
      });

      res.json({
        token,
        matricule,
        nom: employeeName,
        expiresAt,
        durationMs,
        autoClose,
        resetOnActivity,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de lire EMPLOYES.xlsx.';
      res.status(500).json({ message: msg });
    }
  });

  app.get('/api/dashboard', requireEmployeeAuth, async (req, res) => {
    const sess = (req as Request & { employeeSession: EmployeeSession })
      .employeeSession;
    try {
      const csv = await getValidMutuelle();
      const requests = csv.requests.filter(
        (r) => normalizeText(r.adherent) === sess.employeeName,
      );

      let validees = 0;
      let rejetees = 0;
      let retournees = 0;
      let enCours = 0;
      let montantDemande = 0;
      let montantRembourse = 0;

      for (const r of requests) {
        if (r.etatClasse === 'Validée') validees++;
        else if (r.etatClasse === 'Rejetée') rejetees++;
        else if (r.etatClasse === 'Retournée') retournees++;
        else enCours++;
        montantDemande += r.montantDemande;
        montantRembourse += r.montantRemboursement;
      }

      const tauxRemboursement =
        montantDemande > 0
          ? Number(((montantRembourse / montantDemande) * 100).toFixed(1))
          : 0;

      res.json({
        matricule: sess.matricule,
        nom: sess.employeeName,
        dataThroughDate: csv.dataThroughDate,
        expiresAt: sess.expiresAt,
        durationMs: sess.durationMs || SESSION_DURATION_MS,
        autoClose: sess.autoClose,
        resetOnActivity: sess.resetOnActivity,
        summary: {
          totalDemandes: requests.length,
          validees,
          rejetees,
          retournees,
          enCours,
          montantDemande: Number(montantDemande.toFixed(2)),
          montantRembourse: Number(montantRembourse.toFixed(2)),
          resteACharge: Number(
            Math.max(0, montantDemande - montantRembourse).toFixed(2),
          ),
          tauxRemboursement,
        },
        requests,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Impossible de lire MUTUELLE.csv.';
      res.status(500).json({ message: msg });
    }
  });

  app.post('/api/logout', (req, res) => {
    setNoCache(res);
    const token = extractBearer(req);
    if (token) {
      employeeSessions.delete(token);
    }
    res.json({ message: 'Déconnexion effectuée.' });
  });

  // --- Admin HR Data Management API ---

  app.get('/api/admin/status', async (_req, res) => {
    setNoCache(res);
    const authStatus = await getAdminAuthStatus();
    res.json(authStatus);
  });

  app.post('/api/admin/claim', async (req, res) => {
    setNoCache(res);
    const authStatus = await getAdminAuthStatus();
    if (!authStatus.needsSetup) {
      res.status(409).json({
        message: 'Le mot de passe administrateur est déjà configuré.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 8) {
      res.status(400).json({
        message: 'Le mot de passe doit contenir au moins 8 caractères.',
      });
      return;
    }

    const store = hashPassword(password);
    const safePath = assertInsideDataDir(ADMIN_AUTH_PATH);
    await fs.writeFile(safePath, JSON.stringify(store), {
      encoding: 'utf8',
      flag: 'wx',
    });

    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    adminSessions.set(token, {
      token,
      role: 'admin',
      createdAt: now,
      expiresAt: now + ADMIN_SESSION_DURATION_MS,
    });

    res.json({
      token,
      role: 'admin',
      expiresAt: now + ADMIN_SESSION_DURATION_MS,
      message: 'Compte administrateur configuré avec succès.',
    });
  });

  app.post('/api/admin/login', async (req, res) => {
    setNoCache(res);
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(`admin:${ip}`)) {
      res.status(429).json({
        message: 'Trop de tentatives. Veuillez patienter quelques minutes.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ message: 'Mot de passe requis.' });
      return;
    }

    const role = await verifyAdminOrProgrammer(password);
    if (!role) {
      const progStatus = await getProgrammerAuthStatus();
      res.status(401).json({
        message: progStatus.claimed
          ? 'Mot de passe administrateur RH ou programmateur invalide.'
          : 'Mot de passe administrateur RH invalide.',
      });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    adminSessions.set(token, {
      token,
      role,
      createdAt: now,
      expiresAt: now + ADMIN_SESSION_DURATION_MS,
    });
    res.json({
      token,
      role,
      expiresAt: now + ADMIN_SESSION_DURATION_MS,
    });
  });

  // --- Programmer-only Portal & Recovery API ---

  app.get('/api/programmer/status', async (_req, res) => {
    setNoCache(res);
    const progStatus = await getProgrammerAuthStatus();
    const adminStatus = await getAdminAuthStatus();
    res.json({
      ...progStatus,
      adminEnvConfigured: adminStatus.envConfigured,
      adminNeedsSetup: adminStatus.needsSetup,
    });
  });

  app.post('/api/programmer/login', async (req, res) => {
    setNoCache(res);
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(`programmer:${ip}`)) {
      res.status(429).json({
        message: 'Trop de tentatives. Veuillez patienter quelques minutes.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ message: 'Mot de passe programmateur requis.' });
      return;
    }

    const valid = await verifyProgrammerPasscode(password);
    if (!valid) {
      res.status(401).json({
        message:
          'Mot de passe programmateur invalide. Le mot de passe admin RH ne donne pas accès à cet espace.',
      });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    adminSessions.set(token, {
      token,
      role: 'programmer',
      createdAt: now,
      expiresAt: now + ADMIN_SESSION_DURATION_MS,
    });

    res.json({
      token,
      role: 'programmer',
      expiresAt: now + ADMIN_SESSION_DURATION_MS,
    });
  });

  app.post('/api/programmer/change-password', requireProgrammerAuth, async (req, res) => {
    const progStatus = await getProgrammerAuthStatus();
    if (progStatus.envConfigured) {
      res.status(409).json({
        message:
          'Le mot de passe est défini via la variable serveur PROGRAMMER_PASSCODE (.env) et doit y être modifié.',
      });
      return;
    }
    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const newPassword =
      typeof req.body?.newPassword === 'string'
        ? req.body.newPassword.trim()
        : '';
    if (newPassword.length < 8) {
      res.status(400).json({
        message: 'Le nouveau mot de passe doit contenir au moins 8 caractères.',
      });
      return;
    }
    if (!currentPassword || !(await verifyProgrammerPasscode(currentPassword))) {
      res.status(401).json({ message: 'Mot de passe actuel incorrect.' });
      return;
    }
    const store = hashPassword(newPassword);
    const safePath = assertInsideDataDir(PROGRAMMER_AUTH_PATH);
    const tmpPath = assertInsideDataDir(`${PROGRAMMER_AUTH_PATH}.tmp`);
    await fs.writeFile(tmpPath, JSON.stringify(store), 'utf8');
    await fs.rename(tmpPath, safePath);
    res.json({ message: 'Mot de passe programmateur mis à jour.' });
  });

  app.post('/api/programmer/shortcuts', requireProgrammerAuth, async (req, res) => {
    const list = await readPortalShortcuts();
    if (list.length >= MAX_SHORTCUTS) {
      res.status(400).json({
        message: `Nombre maximal de raccourcis atteint (${MAX_SHORTCUTS}).`,
      });
      return;
    }

    const titleFr =
      typeof req.body?.titleFr === 'string' ? req.body.titleFr.trim() : '';
    const titleAr =
      typeof req.body?.titleAr === 'string' ? req.body.titleAr.trim() : '';
    const descriptionFr =
      typeof req.body?.descriptionFr === 'string'
        ? req.body.descriptionFr.trim()
        : '';
    const descriptionAr =
      typeof req.body?.descriptionAr === 'string'
        ? req.body.descriptionAr.trim()
        : '';
    const url = sanitizeShortcutUrl(req.body?.url);
    const iconRaw = req.body?.icon as PortalShortcutIcon;
    const colorRaw = req.body?.color as PortalShortcutColor;

    if (!titleFr) {
      res.status(400).json({ message: 'Le titre du raccourci est requis.' });
      return;
    }
    if (!url) {
      res.status(400).json({
        message: 'URL invalide. Utilisez un lien http:// ou https:// valide.',
      });
      return;
    }

    const created: PortalShortcut = {
      id: `sc-${crypto.randomBytes(6).toString('hex')}`,
      kind: 'external',
      titleFr: titleFr.slice(0, 80),
      titleAr: (titleAr || titleFr).slice(0, 80),
      descriptionFr: descriptionFr.slice(0, 200),
      descriptionAr: (descriptionAr || descriptionFr).slice(0, 200),
      url,
      icon: VALID_SHORTCUT_ICONS.has(iconRaw) ? iconRaw : 'globe',
      color: VALID_SHORTCUT_COLORS.has(colorRaw) ? colorRaw : 'blue',
      order: list.length,
    };

    const updated = await writePortalShortcuts([...list, created]);
    res.status(201).json({ shortcut: created, shortcuts: updated });
  });

  app.put('/api/programmer/shortcuts/:id', requireProgrammerAuth, async (req, res) => {
    const id = String(req.params.id || '');
    const list = await readPortalShortcuts();
    const index = list.findIndex((s) => s.id === id);
    if (index === -1) {
      res.status(404).json({ message: 'Raccourci introuvable.' });
      return;
    }

    const existing = list[index];
    const titleFr =
      typeof req.body?.titleFr === 'string'
        ? req.body.titleFr.trim()
        : existing.titleFr;
    const titleAr =
      typeof req.body?.titleAr === 'string'
        ? req.body.titleAr.trim()
        : existing.titleAr;
    const descriptionFr =
      typeof req.body?.descriptionFr === 'string'
        ? req.body.descriptionFr.trim()
        : existing.descriptionFr;
    const descriptionAr =
      typeof req.body?.descriptionAr === 'string'
        ? req.body.descriptionAr.trim()
        : existing.descriptionAr;
    const iconRaw = req.body?.icon as PortalShortcutIcon;
    const colorRaw = req.body?.color as PortalShortcutColor;

    if (!titleFr) {
      res.status(400).json({ message: 'Le titre du raccourci est requis.' });
      return;
    }

    let nextUrl = existing.url;
    if (existing.kind === 'external') {
      const sanitized = sanitizeShortcutUrl(req.body?.url ?? existing.url);
      if (!sanitized) {
        res.status(400).json({
          message: 'URL invalide. Utilisez un lien http:// ou https:// valide.',
        });
        return;
      }
      nextUrl = sanitized;
    }

    list[index] = {
      ...existing,
      titleFr: titleFr.slice(0, 80),
      titleAr: (titleAr || titleFr).slice(0, 80),
      descriptionFr: descriptionFr.slice(0, 200),
      descriptionAr: (descriptionAr || descriptionFr).slice(0, 200),
      url: nextUrl,
      icon: VALID_SHORTCUT_ICONS.has(iconRaw) ? iconRaw : existing.icon,
      color: VALID_SHORTCUT_COLORS.has(colorRaw) ? colorRaw : existing.color,
    };

    const updated = await writePortalShortcuts(list);
    res.json({ shortcut: list[index], shortcuts: updated });
  });

  app.delete('/api/programmer/shortcuts/:id', requireProgrammerAuth, async (req, res) => {
    const id = String(req.params.id || '');
    const list = await readPortalShortcuts();
    const existing = list.find((s) => s.id === id);
    if (!existing) {
      res.status(404).json({ message: 'Raccourci introuvable.' });
      return;
    }
    if (existing.kind === 'internal-badge') {
      res.status(400).json({
        message: 'Le raccourci Mutuelle · Mode badge ne peut pas être supprimé.',
      });
      return;
    }
    const updated = await writePortalShortcuts(list.filter((s) => s.id !== id));
    res.json({ shortcuts: updated });
  });

  app.get('/api/programmer/timers', requireProgrammerAuth, async (_req, res) => {
    const settings = await readAppSettings();
    res.json({ timers: settings.timers });
  });

  app.put('/api/programmer/timers', requireProgrammerAuth, async (req, res) => {
    const current = await readAppSettings();
    const timers = normalizeTimerSettings(req.body?.timers ?? req.body);
    const updated = await writeAppSettings({
      ...current,
      timers,
    });
    res.json({
      timers: updated.timers,
      message: 'Chronomètres enregistrés et appliqués immédiatement.',
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    setNoCache(res);
    const token = extractBearer(req);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  app.post('/api/admin/change-password', requireAdminAuth, async (req, res) => {
    const sess = (req as Request & { adminSession: AdminSession }).adminSession;
    const authStatus = await getAdminAuthStatus();
    if (authStatus.envConfigured) {
      res.status(409).json({
        message:
          'Le mot de passe est défini via la variable serveur ADMIN_PASSCODE (.env) et doit y être modifié.',
      });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const newPassword =
      typeof req.body?.newPassword === 'string'
        ? req.body.newPassword.trim()
        : '';

    if (newPassword.length < 8) {
      res.status(400).json({
        message: 'Le nouveau mot de passe doit contenir au moins 8 caractères.',
      });
      return;
    }

    if (sess.role !== 'programmer') {
      if (!currentPassword) {
        res.status(400).json({ message: 'Mot de passe actuel requis.' });
        return;
      }
      const valid = await verifyAdminPasscode(currentPassword);
      if (!valid) {
        res.status(401).json({ message: 'Mot de passe actuel incorrect.' });
        return;
      }
    }

    const store = hashPassword(newPassword);
    const safePath = assertInsideDataDir(ADMIN_AUTH_PATH);
    const tmpPath = assertInsideDataDir(`${ADMIN_AUTH_PATH}.tmp`);
    await fs.writeFile(tmpPath, JSON.stringify(store), 'utf8');
    await fs.rename(tmpPath, safePath);

    res.json({
      message:
        sess.role === 'programmer'
          ? 'Mot de passe administrateur réinitialisé.'
          : 'Mot de passe administrateur mis à jour.',
    });
  });

  app.get('/api/admin/files', requireAdminAuth, async (_req, res) => {
    const sample = await isSampleDataset();
    const empBackup = await backupManager.getMeta(EMPLOYEES_FILE);
    const mutBackup = await backupManager.getMeta(MUTUELLE_FILE);
    const badgeBackup = await backupManager.getMeta(BADGE_FILE);

    let employeesInfo = {
      filename: EMPLOYEES_FILE,
      exists: false,
      sizeBytes: 0,
      updatedAt: null as string | null,
      count: 0,
      error: null as string | null,
      backup: empBackup,
    };
    let mutuelleInfo = {
      filename: MUTUELLE_FILE,
      exists: false,
      sizeBytes: 0,
      updatedAt: null as string | null,
      count: 0,
      dataThroughDate: '',
      error: null as string | null,
      backup: mutBackup,
    };
    let badgesInfo = {
      filename: BADGE_FILE,
      exists: false,
      sizeBytes: 0,
      updatedAt: null as string | null,
      count: 0,
      badgeCount: 0,
      skippedNoMatricule: 0,
      error: null as string | null,
      backup: badgeBackup,
    };

    try {
      const dir = await getValidEmployees();
      const stat = await fs.stat(assertInsideDataDir(EMPLOYEES_PATH));
      employeesInfo = {
        filename: EMPLOYEES_FILE,
        exists: true,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
        count: dir.count,
        error: null,
        backup: await backupManager.getMeta(EMPLOYEES_FILE),
      };
    } catch (err) {
      employeesInfo.error =
        err instanceof Error ? err.message : 'Erreur de lecture';
    }

    try {
      const csv = await getValidMutuelle();
      const stat = await fs.stat(assertInsideDataDir(MUTUELLE_PATH));
      mutuelleInfo = {
        filename: MUTUELLE_FILE,
        exists: true,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
        count: csv.requests.length,
        dataThroughDate: csv.dataThroughDate,
        error: null,
        backup: await backupManager.getMeta(MUTUELLE_FILE),
      };
    } catch (err) {
      mutuelleInfo.error =
        err instanceof Error ? err.message : 'Erreur de lecture';
    }

    if (await badgeFileExists()) {
      try {
        const badgeDir = await getValidBadges();
        const stat = await fs.stat(assertInsideDataDir(BADGE_PATH));
        badgesInfo = {
          filename: BADGE_FILE,
          exists: true,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
          count: badgeDir.count,
          badgeCount: badgeDir.badgeCount,
          skippedNoMatricule: badgeDir.skippedNoMatricule,
          error: null,
          backup: await backupManager.getMeta(BADGE_FILE),
        };
      } catch (err) {
        badgesInfo.error =
          err instanceof Error ? err.message : 'Erreur de lecture';
      }
    }

    const settings = await readAppSettings();

    res.json({
      isSampleDataset: sample,
      backupDirName: path.basename(BACKUP_DIR),
      settings,
      employees: employeesInfo,
      mutuelle: mutuelleInfo,
      badges: badgesInfo,
    });
  });

  app.post('/api/admin/settings', requireAdminAuth, async (req, res) => {
    const { allowExportCsv, allowPrint } = req.body ?? {};
    if (
      typeof allowExportCsv !== 'boolean' &&
      typeof allowPrint !== 'boolean'
    ) {
      res.status(400).json({
        message: 'Paramètres invalides.',
      });
      return;
    }

    const current = await readAppSettings();
    const updated = await writeAppSettings({
      ...current,
      allowExportCsv:
        typeof allowExportCsv === 'boolean'
          ? allowExportCsv
          : current.allowExportCsv,
      allowPrint:
        typeof allowPrint === 'boolean' ? allowPrint : current.allowPrint,
    });

    res.json({
      settings: updated,
      message: 'Options d’affichage mises à jour.',
    });
  });

  app.post(
    '/api/admin/upload/employees',
    requireAdminAuth,
    upload.single('file'),
    async (req, res) => {
      if (!req.file) {
        res.status(400).json({ message: 'Aucun fichier .xlsx transmis.' });
        return;
      }
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (ext !== '.xlsx') {
        res.status(400).json({
          message: 'Format invalide. Veuillez importer un fichier .xlsx.',
        });
        return;
      }

      try {
        const parsed = await parseEmployeesXlsxBuffer(req.file.buffer);
        const safePath = assertInsideDataDir(EMPLOYEES_PATH);
        const tmpPath = assertInsideDataDir(`${EMPLOYEES_PATH}.tmp`);
        await fs.writeFile(tmpPath, req.file.buffer);
        await fs.rename(tmpPath, safePath);
        await backupManager.saveBackup(EMPLOYEES_FILE, req.file.buffer);
        employeeCache.invalidate();
        await fs.rm(assertInsideDataDir(SAMPLE_MARKER_PATH), { force: true });

        res.json({
          message: `Fichier EMPLOYES.xlsx mis à jour et sauvegardé (${parsed.count} salariés).`,
          count: parsed.count,
        });
      } catch (err) {
        res.status(400).json({
          message:
            err instanceof Error
              ? err.message
              : 'Impossible de valider le fichier EMPLOYES.xlsx.',
        });
      }
    },
  );

  app.post(
    '/api/admin/upload/mutuelle',
    requireAdminAuth,
    upload.single('file'),
    async (req, res) => {
      if (!req.file) {
        res.status(400).json({ message: 'Aucun fichier .csv transmis.' });
        return;
      }
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (ext !== '.csv') {
        res.status(400).json({
          message: 'Format invalide. Veuillez importer un fichier .csv.',
        });
        return;
      }

      try {
        const parsed = parseMutuelleCsvBuffer(req.file.buffer);
        const safePath = assertInsideDataDir(MUTUELLE_PATH);
        const tmpPath = assertInsideDataDir(`${MUTUELLE_PATH}.tmp`);
        await fs.writeFile(tmpPath, req.file.buffer);
        await fs.rename(tmpPath, safePath);
        await backupManager.saveBackup(MUTUELLE_FILE, req.file.buffer);
        mutuelleCache.invalidate();
        await fs.rm(assertInsideDataDir(SAMPLE_MARKER_PATH), { force: true });

        res.json({
          message: `Fichier MUTUELLE.csv mis à jour et sauvegardé (${parsed.requests.length} demandes).`,
          count: parsed.requests.length,
          dataThroughDate: parsed.dataThroughDate,
        });
      } catch (err) {
        res.status(400).json({
          message:
            err instanceof Error
              ? err.message
              : 'Impossible de valider le fichier MUTUELLE.csv.',
        });
      }
    },
  );

  app.post(
    '/api/admin/upload/badges',
    requireAdminAuth,
    upload.single('file'),
    async (req, res) => {
      if (!req.file) {
        res.status(400).json({ message: 'Aucun fichier .csv transmis.' });
        return;
      }
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (ext !== '.csv') {
        res.status(400).json({
          message: 'Format invalide. Veuillez importer un fichier .csv.',
        });
        return;
      }

      try {
        const parsed = parseBadgeCsvBuffer(req.file.buffer);
        const safePath = assertInsideDataDir(BADGE_PATH);
        const tmpPath = assertInsideDataDir(`${BADGE_PATH}.tmp`);
        await fs.writeFile(tmpPath, req.file.buffer);
        await fs.rename(tmpPath, safePath);
        await backupManager.saveBackup(BADGE_FILE, req.file.buffer);
        badgeCache.invalidate();

        res.json({
          message: `Fichier BADGE.csv mis à jour et sauvegardé (${parsed.count} salariés, ${parsed.badgeCount} badges).`,
          count: parsed.count,
          badgeCount: parsed.badgeCount,
        });
      } catch (err) {
        res.status(400).json({
          message:
            err instanceof Error
              ? err.message
              : 'Impossible de valider le fichier BADGE.csv.',
        });
      }
    },
  );

  app.post('/api/admin/restore-backup', requireAdminAuth, async (_req, res) => {
    const empRestored = await backupManager.restoreForce(EMPLOYEES_FILE);
    const mutRestored = await backupManager.restoreForce(MUTUELLE_FILE);
    const badgeRestored = await backupManager.restoreForce(BADGE_FILE);
    employeeCache.invalidate();
    mutuelleCache.invalidate();
    badgeCache.invalidate();

    if (!empRestored && !mutRestored && !badgeRestored) {
      res.status(404).json({
        message: `Aucune sauvegarde valide trouvée dans ${path.basename(BACKUP_DIR)}.`,
      });
      return;
    }

    const restoredList = [
      empRestored ? EMPLOYEES_FILE : null,
      mutRestored ? MUTUELLE_FILE : null,
      badgeRestored ? BADGE_FILE : null,
    ]
      .filter(Boolean)
      .join(', ');

    res.json({
      message: `Sauvegarde restaurée avec succès : ${restoredList}.`,
    });
  });

  app.post('/api/admin/reload', requireAdminAuth, async (_req, res) => {
    employeeCache.invalidate();
    mutuelleCache.invalidate();
    badgeCache.invalidate();
    res.json({ message: 'Cache des fichiers actualisé.' });
  });

  app.get(
    '/api/admin/template/employees',
    requireAdminAuth,
    async (_req, res) => {
      const buf = await buildEmployeesXlsxBuffer(SAMPLE_EMPLOYEES.slice(0, 2));
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="MODELE_EMPLOYES.xlsx"',
      );
      res.send(buf);
    },
  );

  app.get(
    '/api/admin/template/mutuelle',
    requireAdminAuth,
    (_req, res) => {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="MODELE_MUTUELLE.csv"',
      );
      res.send(buildSampleMutuelleCsv());
    },
  );

  app.get(
    '/api/admin/template/badges',
    requireAdminAuth,
    (_req, res) => {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="MODELE_BADGE.csv"',
      );
      res.send(buildSampleBadgeCsv());
    },
  );

  // Error handler for multer / body limits
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          message: 'Fichier trop volumineux (limite maximale : 5 Mo).',
        });
        return;
      }
      res.status(400).json({ message: 'Erreur lors du transfert du fichier.' });
      return;
    }
    res.status(500).json({ message: 'Erreur interne du serveur.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GE - Mon Espace Mutuelle Web running on http://localhost:${PORT}`);
  });
}

buildApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
