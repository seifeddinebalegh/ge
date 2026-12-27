import fs from 'node:fs/promises';
import JSZip from 'jszip';

export interface EmployeeEntry {
  matricule: string;
  name: string;
  department?: string;
}

export interface EmployeesDirectory {
  entries: EmployeeEntry[];
  byMatricule: Map<string, EmployeeEntry>;
  count: number;
}

export type EtatClasse = 'Validée' | 'Rejetée' | 'Retournée' | 'En cours';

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

export interface MutuelleDataset {
  requests: MutuelleRequest[];
  dataThroughDate: string;
}

export interface BadgeEntry {
  badge: string;
  matricule: string;
  name?: string;
}

export interface BadgeDirectory {
  entries: BadgeEntry[];
  byBadge: Map<string, BadgeEntry>;
  count: number;
  badgeCount: number;
  skippedNoMatricule: number;
}

export function normalizeText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function normalizeMatricule(value: string): string {
  const digits = String(value ?? '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length < 4) return digits.padStart(4, '0');
  return digits.slice(-4);
}

export function normalizeBadgeCode(value: string): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function lookupEmployeeByMatricule(
  byMatricule: Map<string, EmployeeEntry>,
  matricule: string,
): EmployeeEntry | null {
  const key = normalizeMatricule(matricule);
  if (!key) return null;
  return byMatricule.get(key) ?? null;
}

export function resolveBadgeEntry(
  directory: BadgeDirectory,
  badgeCode: string,
): BadgeEntry | null {
  const normalized = normalizeBadgeCode(badgeCode);
  if (!normalized) return null;
  const direct = directory.byBadge.get(normalized);
  if (direct) return direct;
  // Also match stripped leading zeros (common across RFID/HID readers)
  const stripped = normalized.replace(/^0+/, '');
  if (stripped && stripped !== normalized) {
    for (const [k, v] of directory.byBadge.entries()) {
      if (k.replace(/^0+/, '') === stripped) return v;
    }
  }
  return null;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    .replace(/&amp;/g, '&');
}

function colLettersToIndex(letters: string): number {
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siMatches = xml.matchAll(/<si[^>]*>([\s\S]*?)<\/si>/g);
  for (const siMatch of siMatches) {
    const inner = siMatch[1];
    let combined = '';
    const tMatches = inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g);
    for (const tMatch of tMatches) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function parseSheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowMatches = xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g);
  for (const rowMatch of rowMatches) {
    const rowContent = rowMatch[1];
    const row: string[] = [];
    const cellMatches = rowContent.matchAll(
      /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
    );
    let fallbackCol = 0;
    for (const cellMatch of cellMatches) {
      const attrs = cellMatch[1] || '';
      const body = cellMatch[2] || '';
      const refMatch = attrs.match(/\br="([A-Z]+)\d+"/i);
      const colIdx = refMatch
        ? colLettersToIndex(refMatch[1].toUpperCase())
        : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tMatches = body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g);
        for (const tMatch of tMatches) {
          value += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = body.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        const raw = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number(raw);
          value = Number.isInteger(idx) ? (sharedStrings[idx] ?? '') : '';
        } else {
          value = raw;
        }
      }
      row[colIdx] = value.trim();
    }
    if (row.some((c) => c && c.trim().length > 0)) {
      rows.push(row.map((c) => c ?? ''));
    }
  }
  return rows;
}

export async function parseEmployeesXlsxBuffer(
  buffer: Buffer,
): Promise<EmployeesDirectory> {
  if (!buffer || buffer.length < 32) {
    throw new Error('Fichier EMPLOYES.xlsx vide ou corrompu.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Format XLSX invalide (archive ZIP illisible).');
  }

  const sharedEntry = zip.file('xl/sharedStrings.xml');
  const sharedStrings = sharedEntry
    ? parseSharedStrings(await sharedEntry.async('text'))
    : [];

  let sheetFile = zip.file('xl/worksheets/sheet1.xml');
  if (!sheetFile) {
    const candidates = zip.file(/^xl\/worksheets\/sheet\d+\.xml$/i);
    if (candidates.length > 0) sheetFile = candidates[0];
  }
  if (!sheetFile) {
    throw new Error('Aucune feuille trouvée dans EMPLOYES.xlsx.');
  }

  const sheetXml = await sheetFile.async('text');
  const rows = parseSheetRows(sheetXml, sharedStrings);
  if (rows.length === 0) {
    throw new Error('Le fichier EMPLOYES.xlsx ne contient aucune donnée.');
  }

  const headerNorm = rows[0].map((h) => normalizeText(h));
  let matCol = headerNorm.findIndex((h) =>
    /MATRICULE|MAT\b|ID\b|CODE/.test(h),
  );
  let nameCol = headerNorm.findIndex((h) =>
    /NOM|ADHERENT|SALARIE|EMPLOYE|NAME/.test(h),
  );
  const prenomCol = headerNorm.findIndex((h) => /PRENOM|FIRST/.test(h));
  const deptCol = headerNorm.findIndex((h) =>
    /SERVICE|DEPARTEMENT|DIRECTION|DEPT|UNITE/.test(h),
  );

  let startRow = 1;
  if (matCol === -1 && nameCol === -1) {
    // Fallback: assume col 0 = matricule, col 1 = nom
    matCol = 0;
    nameCol = 1;
    startRow = /^\d+$/.test((rows[0][0] || '').trim()) ? 0 : 1;
  } else {
    if (matCol === -1) matCol = 0;
    if (nameCol === -1) nameCol = matCol === 0 ? 1 : 0;
  }

  const entries: EmployeeEntry[] = [];
  const byMatricule = new Map<string, EmployeeEntry>();

  for (let i = startRow; i < rows.length; i++) {
    const row = rows[i];
    const matricule = normalizeMatricule(row[matCol] || '');
    if (!/^\d{4}$/.test(matricule)) continue;

    let rawName = row[nameCol] || '';
    if (prenomCol !== -1 && prenomCol !== nameCol && row[prenomCol]) {
      rawName = `${rawName} ${row[prenomCol]}`.trim();
    }
    const name = normalizeText(rawName);
    if (!name) continue;

    const department =
      deptCol !== -1 && row[deptCol] ? row[deptCol].trim() : undefined;

    const entry: EmployeeEntry = { matricule, name, department };
    entries.push(entry);
    byMatricule.set(matricule, entry);
  }

  if (entries.length === 0) {
    throw new Error(
      'Aucun salarié valide trouvé dans EMPLOYES.xlsx (colonnes Matricule et Nom requises).',
    );
  }

  return { entries, byMatricule, count: entries.length };
}

function detectDelimiter(headerLine: string): string {
  const counts = {
    ';': (headerLine.match(/;/g) || []).length,
    ',': (headerLine.match(/,/g) || []).length,
    '\t': (headerLine.match(/\t/g) || []).length,
  };
  if (counts[';'] >= counts[','] && counts[';'] >= counts['\t']) return ';';
  if (counts['\t'] > counts[',']) return '\t';
  return ',';
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseCsvRows(buffer: Buffer): string[][] {
  let text = buffer.toString('utf8');
  if (text.includes('\uFFFD')) {
    text = buffer.toString('latin1');
  }
  text = text.replace(/^\uFEFF/, '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const delimiter = detectDelimiter(lines[0]);
  return lines.map((line) => parseCsvLine(line, delimiter));
}

function parseAmount(raw: string): number {
  const cleaned = String(raw ?? '')
    .replace(/\s+/g, '')
    .replace(/[A-Za-z€$]+/g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

function classifyEtat(raw: string): EtatClasse {
  const norm = normalizeText(raw);
  if (/VALID|REMBOUR|PAYE|ACCEPTE|CLOTURE|REGLE/.test(norm)) return 'Validée';
  if (/REJET|REFUS|ANNUL|IRRECEV/.test(norm)) return 'Rejetée';
  if (/RETOUR|INCOMPLET|PIECE|COMPLEMENT|ATTENTE/.test(norm)) return 'Retournée';
  return 'En cours';
}

function parseDateForSort(raw: string): number {
  if (!raw) return 0;
  const dmy = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
  }
  const ymd = raw.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (ymd) {
    return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])).getTime();
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseMutuelleCsvBuffer(buffer: Buffer): MutuelleDataset {
  const rows = parseCsvRows(buffer);
  if (rows.length < 2) {
    throw new Error('Le fichier MUTUELLE.csv est vide ou incomplet.');
  }

  const headers = rows[0].map((h) => normalizeText(h));
  const findCol = (pattern: RegExp) => headers.findIndex((h) => pattern.test(h));

  const adherentCol = findCol(/ADHERENT|SALARIE|EMPLOYE|^NOM$/);
  const benefCol = findCol(/BENEFICIAIRE|PATIENT|AYANT/);
  const lienCol = findCol(/LIEN|QUALITE|PARENTE/);
  const dossierCol = findCol(/DOSSIER|NUMERO|NUM|REF|ID/);
  const dateSoinCol = findCol(/SOIN|ACTE|FACTURE/);
  const dateDepotCol = findCol(/DEPOT|RECEPTION|DEMANDE|ENVOI/);
  const dateTraitCol = findCol(/TRAITEMENT|REGLEMENT|PAYE|REMBOURS/);
  const typeCol = findCol(/TYPE|PRESTATION|NATURE|RUBRIQUE|CATEGORIE/);
  const demandeCol = findCol(/MONTANT.*DEMAND|FRAIS|ENGAGE|DEPENSE|DEMAND/);
  const rembCol = findCol(/MONTANT.*REMB|REMBOURSEMENT|PAYE|REGLE/);
  const etatCol = findCol(/ETAT|STATUT|STATUS|DECISION/);
  const motifCol = findCol(/MOTIF|OBSERVATION|COMMENTAIRE|REMARQUE/);

  if (adherentCol === -1) {
    throw new Error(
      'Colonne Adhérent introuvable dans MUTUELLE.csv.',
    );
  }

  const requests: MutuelleRequest[] = [];
  let maxDateTs = 0;
  let dataThroughDate = '';

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const adherentRaw = row[adherentCol] || '';
    if (!adherentRaw.trim()) continue;

    const etatOriginal = etatCol !== -1 ? (row[etatCol] || 'En cours') : 'En cours';
    const dateDepot = dateDepotCol !== -1 ? (row[dateDepotCol] || '') : '';
    const dateTraitement = dateTraitCol !== -1 ? (row[dateTraitCol] || '') : '';
    const dateSoin = dateSoinCol !== -1 ? (row[dateSoinCol] || '') : '';

    for (const candidate of [dateTraitement, dateDepot, dateSoin]) {
      const ts = parseDateForSort(candidate);
      if (ts > maxDateTs) {
        maxDateTs = ts;
        dataThroughDate = candidate;
      }
    }

    requests.push({
      id: `req-${i}`,
      adherent: adherentRaw.trim(),
      beneficiaire:
        benefCol !== -1 && row[benefCol]
          ? row[benefCol].trim()
          : adherentRaw.trim(),
      lien: lienCol !== -1 && row[lienCol] ? row[lienCol].trim() : 'Adhérent',
      numeroDossier:
        dossierCol !== -1 && row[dossierCol]
          ? row[dossierCol].trim()
          : `DOS-${String(i).padStart(4, '0')}`,
      dateSoin,
      dateDepot,
      dateTraitement,
      typePrestation:
        typeCol !== -1 && row[typeCol]
          ? row[typeCol].trim()
          : 'Consultation médicale',
      montantDemande: demandeCol !== -1 ? parseAmount(row[demandeCol]) : 0,
      montantRemboursement: rembCol !== -1 ? parseAmount(row[rembCol]) : 0,
      etatOriginal: etatOriginal.trim() || 'En cours',
      etatClasse: classifyEtat(etatOriginal),
      motif: motifCol !== -1 ? (row[motifCol] || '').trim() : '',
    });
  }

  if (requests.length === 0) {
    throw new Error('Aucune demande valide trouvée dans MUTUELLE.csv.');
  }

  return { requests, dataThroughDate };
}

export function parseBadgeCsvBuffer(buffer: Buffer): BadgeDirectory {
  const rows = parseCsvRows(buffer);
  if (rows.length < 2) {
    throw new Error('Le fichier BADGE.csv est vide ou incomplet.');
  }

  const headers = rows[0].map((h) => normalizeText(h));
  let badgeCol = headers.findIndex((h) => /BADGE|CARTE|RFID|UID|NFC|TAG/.test(h));
  let matCol = headers.findIndex((h) => /MATRICULE|MAT\b|ID\b/.test(h));
  const nameCol = headers.findIndex((h) => /NOM|SALARIE|EMPLOYE|ADHERENT/.test(h));

  if (badgeCol === -1) badgeCol = 0;
  if (matCol === -1) matCol = badgeCol === 0 ? 1 : 0;

  const entries: BadgeEntry[] = [];
  const byBadge = new Map<string, BadgeEntry>();
  const uniqueMatricules = new Set<string>();
  let skippedNoMatricule = 0;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const badge = normalizeBadgeCode(row[badgeCol] || '');
    if (!badge) continue;
    const matricule = normalizeMatricule(row[matCol] || '');
    if (!/^\d{4}$/.test(matricule)) {
      skippedNoMatricule++;
      continue;
    }
    const name = nameCol !== -1 ? (row[nameCol] || '').trim() : undefined;
    const entry: BadgeEntry = { badge, matricule, name };
    entries.push(entry);
    byBadge.set(badge, entry);
    uniqueMatricules.add(matricule);
  }

  if (entries.length === 0) {
    throw new Error('Aucune association badge/matricule valide trouvée dans BADGE.csv.');
  }

  return {
    entries,
    byBadge,
    count: uniqueMatricules.size,
    badgeCount: entries.length,
    skippedNoMatricule,
  };
}

export function buildSampleBadgeCsv(): string {
  const lines = [
    'BADGE;MATRICULE;NOM',
    '0004128956;1001;BENALI KARIM',
    '0004128971;1002;MANSOURI AMINA',
    '0004128988;1003;TRABELSI YOUSSEF',
    '0004129004;1004;GHARBI SALMA',
  ];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export async function loadEmployeesFile(
  filePath: string,
): Promise<EmployeesDirectory> {
  const buffer = await fs.readFile(filePath);
  return parseEmployeesXlsxBuffer(buffer);
}

export async function loadMutuelleFile(
  filePath: string,
): Promise<MutuelleDataset> {
  const buffer = await fs.readFile(filePath);
  return parseMutuelleCsvBuffer(buffer);
}

export async function loadBadgeFile(filePath: string): Promise<BadgeDirectory> {
  const buffer = await fs.readFile(filePath);
  return parseBadgeCsvBuffer(buffer);
}

export class CachedFileLoader<T> {
  private cached: { path: string; mtimeMs: number; value: T } | null = null;
  private loader: (filePath: string) => Promise<T>;

  constructor(loader: (filePath: string) => Promise<T>) {
    this.loader = loader;
  }

  async get(filePath: string): Promise<T> {
    const stat = await fs.stat(filePath);
    if (
      this.cached &&
      this.cached.path === filePath &&
      this.cached.mtimeMs === stat.mtimeMs
    ) {
      return this.cached.value;
    }
    const value = await this.loader(filePath);
    this.cached = { path: filePath, mtimeMs: stat.mtimeMs, value };
    return value;
  }

  invalidate(): void {
    this.cached = null;
  }
}
