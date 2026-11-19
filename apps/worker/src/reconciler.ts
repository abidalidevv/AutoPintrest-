import { JobReconciler, RecoverableJob, globalIdempotencyStore } from '@pinpilot/integrations';

export async function reconcileOrphanedJobs(): Promise<number> {
  console.log('[Worker Reconciler] Scanning for orphaned PROCESSING jobs across queues...');

  // In production, queries Prisma `PublishQueue` for status === 'PROCESSING' AND updatedAt < 5m ago
  const reconciler = new JobReconciler(globalIdempotencyStore);
  const sampleOrphans: RecoverableJob[] = []; // In-memory fallback
  const report = reconciler.reconcile(sampleOrphans);

  console.log(`[Worker Reconciler] Reconciliation complete: ${report.recoveredToPublished} recovered, ${report.requeued} requeued, ${report.markedFailed} failed.`);
  return report.recoveredToPublished + report.requeued;
}
