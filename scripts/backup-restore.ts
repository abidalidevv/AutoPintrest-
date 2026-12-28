import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export interface BackupMetadata {
  timestamp: string;
  version: string;
  checksumSha256: string;
  tables: string[];
  recordCount: number;
}

export class DatabaseBackupService {
  private backupDir: string;

  constructor(backupDir = './backups') {
    this.backupDir = backupDir;
    if (!existsSync(this.backupDir)) {
      mkdirSync(this.backupDir, { recursive: true });
    }
  }

  /**
   * Creates a legacy JSON export only. For database recovery use scripts/recovery.mjs.
   */
  createBackup(payload: Record<string, any[]>): { filePath: string; metadata: BackupMetadata } {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `pinpilot_backup_${timestamp}.json`;
    const filePath = join(this.backupDir, filename);

    const jsonContent = JSON.stringify(payload, null, 2);
    const checksum = createHash('sha256').update(jsonContent).digest('hex');

    const totalRecords = Object.values(payload).reduce((acc, table) => acc + table.length, 0);

    const metadata: BackupMetadata = {
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      checksumSha256: checksum,
      tables: Object.keys(payload),
      recordCount: totalRecords,
    };

    const finalArchive = {
      metadata,
      data: payload,
    };

    writeFileSync(filePath, JSON.stringify(finalArchive, null, 2), 'utf-8');
    return { filePath, metadata };
  }

  /**
   * Validates an export without changing a database.
   */
  verifyExport(filePath: string) {
    if (!existsSync(filePath)) {
      throw new Error(`Backup file not found at: ${filePath}`);
    }

    const raw = readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);

    const dataString = JSON.stringify(parsed.data, null, 2);
    const calculatedChecksum = createHash('sha256').update(dataString).digest('hex');

    if (calculatedChecksum !== parsed.metadata.checksumSha256) {
      throw new Error(
        `Backup checksum mismatch! File may be corrupted or tampered. Expected ${parsed.metadata.checksumSha256}, got ${calculatedChecksum}`
      );
    }

    const tables = Object.keys(parsed.data);
    const records = Object.values(parsed.data).reduce<number>((sum, rows) => {
      if (!Array.isArray(rows)) throw new Error('Invalid export rows');
      return sum + rows.length;
    }, 0);
    if (JSON.stringify(tables) !== JSON.stringify(parsed.metadata.tables) || records !== parsed.metadata.recordCount) {
      throw new Error('Export metadata mismatch');
    }
    return { valid: true, tables: tables.length, records };
  }
}

if (/backup-restore\.(ts|js)$/.test(process.argv[1] ?? '')) {
  console.error('Use node scripts/recovery.mjs for PostgreSQL and media recovery.');
  process.exitCode = 1;
}
