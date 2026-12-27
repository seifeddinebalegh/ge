import fs from 'node:fs/promises';
import path from 'node:path';

export interface BackupMeta {
  exists: boolean;
  sizeBytes: number;
  updatedAt: string | null;
}

export class BackupManager {
  private dataDir: string;
  private backupDir: string;

  constructor(dataDir: string, backupDir: string) {
    this.dataDir = path.resolve(dataDir);
    this.backupDir = path.resolve(backupDir);
  }

  private assertSafeFilename(filename: string): string {
    const base = path.basename(filename);
    if (!base || base !== filename || base.includes('..')) {
      throw new Error('Nom de fichier de sauvegarde invalide.');
    }
    return base;
  }

  private dataPath(filename: string): string {
    return path.resolve(this.dataDir, this.assertSafeFilename(filename));
  }

  private backupPath(filename: string): string {
    return path.resolve(this.backupDir, this.assertSafeFilename(filename));
  }

  async saveBackup(filename: string, buffer: Buffer): Promise<void> {
    await fs.mkdir(this.backupDir, { recursive: true });
    const target = this.backupPath(filename);
    const tmp = `${target}.tmp`;
    await fs.writeFile(tmp, buffer);
    await fs.rename(tmp, target);
  }

  async saveBackupFromFile(filename: string): Promise<void> {
    const src = this.dataPath(filename);
    const dst = this.backupPath(filename);
    const srcStat = await fs.stat(src);
    try {
      const dstStat = await fs.stat(dst);
      if (dstStat.mtimeMs >= srcStat.mtimeMs && dstStat.size === srcStat.size) {
        return;
      }
    } catch {
      // No backup yet, proceed to create
    }
    const buf = await fs.readFile(src);
    await this.saveBackup(filename, buf);
  }

  async restoreIfMissing(filename: string): Promise<boolean> {
    const dst = this.dataPath(filename);
    try {
      await fs.access(dst);
      return false;
    } catch {
      return this.restoreForce(filename);
    }
  }

  async restoreForce(filename: string): Promise<boolean> {
    const src = this.backupPath(filename);
    const dst = this.dataPath(filename);
    try {
      const buf = await fs.readFile(src);
      await fs.mkdir(this.dataDir, { recursive: true });
      const tmp = `${dst}.tmp`;
      await fs.writeFile(tmp, buf);
      await fs.rename(tmp, dst);
      return true;
    } catch {
      return false;
    }
  }

  async getMeta(filename: string): Promise<BackupMeta> {
    try {
      const stat = await fs.stat(this.backupPath(filename));
      return {
        exists: true,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      };
    } catch {
      return {
        exists: false,
        sizeBytes: 0,
        updatedAt: null,
      };
    }
  }
}
