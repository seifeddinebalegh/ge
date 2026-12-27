import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { buildSampleBadgeCsv, type EmployeeEntry } from './dataParsers.ts';

export const SAMPLE_EMPLOYEES: EmployeeEntry[] = [
  { matricule: '1001', name: 'BENALI KARIM', department: 'Production' },
  { matricule: '1002', name: 'MANSOURI AMINA', department: 'Qualité' },
  { matricule: '1003', name: 'TRABELSI YOUSSEF', department: 'Maintenance' },
  { matricule: '1004', name: 'GHARBI SALMA', department: 'Ressources Humaines' },
];

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function buildEmployeesXlsxBuffer(
  employees: EmployeeEntry[] = SAMPLE_EMPLOYEES,
): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Employes" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`,
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellXfs count="1"><xf/></cellXfs>
</styleSheet>`,
  );

  const cell = (ref: string, text: string) =>
    `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(text)}</t></is></c>`;

  const rowXml: string[] = [
    `<row r="1">${cell('A1', 'MATRICULE')}${cell('B1', 'NOM')}${cell('C1', 'SERVICE')}</row>`,
  ];

  employees.forEach((emp, i) => {
    const r = i + 2;
    rowXml.push(
      `<row r="${r}">${cell(`A${r}`, emp.matricule)}${cell(`B${r}`, emp.name)}${cell(`C${r}`, emp.department || '')}</row>`,
    );
  });

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowXml.join('\n    ')}
  </sheetData>
</worksheet>`,
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}

export function buildSampleMutuelleCsv(): string {
  const rows = [
    'ADHERENT;BENEFICIAIRE;LIEN;NUMERO_DOSSIER;DATE_SOIN;DATE_DEPOT;DATE_TRAITEMENT;TYPE_PRESTATION;MONTANT_DEMANDE;MONTANT_REMBOURSEMENT;ETAT;MOTIF',
    'BENALI KARIM;BENALI KARIM;Adhérent;DOS-2026-0101;12/10/2026;14/10/2026;20/10/2026;Consultation spécialiste;80.00;64.00;Validée;',
    'BENALI KARIM;BENALI LINA;Enfant;DOS-2026-0102;22/10/2026;24/10/2026;02/11/2026;Pharmacie;145.50;116.40;Validée;',
    'BENALI KARIM;BENALI KARIM;Adhérent;DOS-2026-0103;05/11/2026;07/11/2026;15/11/2026;Optique;420.00;250.00;Validée;',
    'BENALI KARIM;BENALI NADIA;Conjoint;DOS-2026-0104;18/11/2026;20/11/2026;;Analyses biologiques;95.00;0.00;Retournée;Ordonnance manquante',
    'BENALI KARIM;BENALI KARIM;Adhérent;DOS-2026-0105;01/12/2026;03/12/2026;;Soins dentaires;210.00;0.00;En cours;',
    'BENALI KARIM;BENALI LINA;Enfant;DOS-2026-0106;10/11/2026;12/11/2026;19/11/2026;Acte hors nomenclature;120.00;0.00;Rejetée;Prestation non couverte',
    'MANSOURI AMINA;MANSOURI AMINA;Adhérent;DOS-2026-0201;08/10/2026;10/10/2026;18/10/2026;Consultation généraliste;55.00;44.00;Validée;',
    'MANSOURI AMINA;MANSOURI AMINA;Adhérent;DOS-2026-0202;29/10/2026;02/11/2026;11/11/2026;Pharmacie;182.00;145.60;Validée;',
    'MANSOURI AMINA;MANSOURI RAYAN;Enfant;DOS-2026-0203;16/11/2026;18/11/2026;;Radiologie;160.00;0.00;En cours;',
    'TRABELSI YOUSSEF;TRABELSI YOUSSEF;Adhérent;DOS-2026-0301;14/10/2026;16/10/2026;25/10/2026;Soins dentaires;340.00;272.00;Validée;',
    'TRABELSI YOUSSEF;TRABELSI YOUSSEF;Adhérent;DOS-2026-0302;04/11/2026;06/11/2026;14/11/2026;Pharmacie;68.00;0.00;Rejetée;Délai dépassé',
    'GHARBI SALMA;GHARBI SALMA;Adhérent;DOS-2026-0401;20/10/2026;22/10/2026;30/10/2026;Maternité;520.00;468.00;Validée;',
    'GHARBI SALMA;GHARBI SALMA;Adhérent;DOS-2026-0402;11/11/2026;13/11/2026;21/11/2026;Consultation spécialiste;90.00;72.00;Validée;',
  ];
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function ensureSampleData(dataDir: string): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  const empPath = path.resolve(dataDir, 'EMPLOYES.xlsx');
  const mutPath = path.resolve(dataDir, 'MUTUELLE.csv');
  const badgePath = path.resolve(dataDir, 'BADGE.csv');
  const markerPath = path.resolve(dataDir, '.sample-dataset');

  let seededAny = false;
  if (!(await fileExists(empPath))) {
    const buf = await buildEmployeesXlsxBuffer(SAMPLE_EMPLOYEES);
    await fs.writeFile(empPath, buf);
    seededAny = true;
  }
  if (!(await fileExists(mutPath))) {
    await fs.writeFile(mutPath, buildSampleMutuelleCsv(), 'utf8');
    seededAny = true;
  }
  if (!(await fileExists(badgePath))) {
    await fs.writeFile(badgePath, buildSampleBadgeCsv(), 'utf8');
    seededAny = true;
  }
  if (seededAny) {
    await fs.writeFile(markerPath, new Date().toISOString(), 'utf8');
  }
}
