import { prisma, PinStatus, BatchStatus, JobStatus } from '@pinpilot/database';

/**
 * Recovers orphaned PROCESSING pins and generation batches after a worker crash or restart.
 */
export async function reconcileOrphanedJobs(): Promise<number> {
  if (process.env.NODE_ENV === 'test') return 0;

  let recoveredCount = 0;
  try {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);

    // 1. Recover pins stuck in PROCESSING without completing for > 5 minutes
    const stalePins = await prisma.pin.findMany({
      where: {
        status: PinStatus.PROCESSING,
        updatedAt: { lt: fiveMinutesAgo },
      },
      include: { scheduledJob: true },
    });

    for (const pin of stalePins) {
      await prisma.$transaction(async (tx) => {
        await tx.pin.update({
          where: { id: pin.id },
          data: {
            status: PinStatus.FAILED,
            lastError: 'Recovered orphaned PROCESSING job after worker restart.',
          },
        });
        if (pin.scheduledJob) {
          await tx.scheduledJob.update({
            where: { id: pin.scheduledJob.id },
            data: { status: JobStatus.FAILED, lockedAt: null, lockedBy: null },
          });
        }
      });
      recoveredCount++;
    }

    // 2. Recover stale generation batches stuck in PROCESSING for > 15 minutes
    const staleBatches = await prisma.generationBatch.updateMany({
      where: {
        status: BatchStatus.PROCESSING,
        updatedAt: { lt: fifteenMinutesAgo },
      },
      data: {
        status: BatchStatus.FAILED,
        errorDetails: 'Marked FAILED after worker interruption timeout.',
      },
    });
    recoveredCount += staleBatches.count;

    if (recoveredCount > 0) {
      console.log(`[Worker Reconciler] Recovered ${recoveredCount} orphaned job(s) cleanly.`);
    }
  } catch (err: any) {
    console.warn(`[Worker Reconciler] Database reconciliation skipped: ${err?.message}`);
  }

  return recoveredCount;
}

