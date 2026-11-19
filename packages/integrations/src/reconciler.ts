import { IdempotencyStore, globalIdempotencyStore } from './publisher.js';

export interface RecoverableJob {
  id: string;
  creativeId: string;
  accountId: string;
  boardId: string;
  status: 'QUEUED' | 'PROCESSING' | 'PUBLISHED' | 'FAILED';
  attempts: number;
  maxAttempts: number;
  lastUpdatedAt: Date;
  idempotencyKey?: string;
  error?: string;
}

export interface ReconciliationReport {
  scanned: number;
  recoveredToPublished: number;
  requeued: number;
  markedFailed: number;
}

export class JobReconciler {
  constructor(
    private idempotencyStore: IdempotencyStore = globalIdempotencyStore,
    private orphanThresholdMs: number = 5 * 60 * 1000 // 5 minutes
  ) {}

  reconcile(jobs: RecoverableJob[], now = new Date()): ReconciliationReport {
    const report: ReconciliationReport = {
      scanned: 0,
      recoveredToPublished: 0,
      requeued: 0,
      markedFailed: 0,
    };

    const thresholdTime = now.getTime() - this.orphanThresholdMs;

    for (const job of jobs) {
      if (job.status !== 'PROCESSING') continue;

      // Only evaluate orphaned jobs that have been stuck beyond threshold
      if (job.lastUpdatedAt.getTime() > thresholdTime) continue;

      report.scanned++;

      const key =
        job.idempotencyKey || `pinpilot:${job.accountId}:${job.boardId}:${job.creativeId}`;

      // 1. If idempotency store has record, pin was successfully published before crash
      if (this.idempotencyStore.has(key)) {
        job.status = 'PUBLISHED';
        job.lastUpdatedAt = now;
        report.recoveredToPublished++;
        continue;
      }

      // 2. If under retry limit, re-queue
      if (job.attempts < job.maxAttempts) {
        job.status = 'QUEUED';
        job.lastUpdatedAt = now;
        report.requeued++;
      } else {
        // 3. Exceeded retries, mark failed
        job.status = 'FAILED';
        job.error = `Job orphaned in PROCESSING state and exceeded ${job.maxAttempts} retry attempts.`;
        job.lastUpdatedAt = now;
        report.markedFailed++;
      }
    }

    return report;
  }
}
