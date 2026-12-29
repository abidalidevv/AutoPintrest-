import { checkHostedImages } from './asset-sync.js';
import {
  PinDispatcher,
  globalCircuitBreaker,
  globalIdempotencyStore,
  JobReconciler,
  RecoverableJob,
} from '@pinpilot/integrations';
import { DEMO_SCHEDULED_PINS, ScheduledPinDto } from '@pinpilot/shared';
import { reconcileOrphanedJobs, closeReconcilerQueues } from './reconciler.js';
import { syncDueWebsites } from './website-sync.js';
import { syncWordPressConnectorAutoSchedule } from './wordpress-connector-sync.js';

export interface WorkerConfig {
  pollIntervalMs?: number; // Default 10 seconds
  reconcileIntervalMs?: number; // Default 30 seconds
  autopilotIntervalMs?: number; // Default 60 seconds
  dryRunMode?: boolean; // Default true in dev
}

export class WorkerEngine {
  private isRunning = false;
  private pollTimer?: NodeJS.Timeout;
  private reconcileTimer?: NodeJS.Timeout;
  private websiteSyncTimer?: NodeJS.Timeout;
  private wpConnectorTimer?: NodeJS.Timeout;
  private dispatcher: PinDispatcher;
  private reconciler: JobReconciler;
  private inMemoryQueue: ScheduledPinDto[] =
    process.env.ENABLE_DEMO_WORKER_PINS === 'true' ? [...DEMO_SCHEDULED_PINS] : [];

  constructor(private config: WorkerConfig = {}) {
    this.dispatcher = new PinDispatcher(globalCircuitBreaker, globalIdempotencyStore);
    this.reconciler = new JobReconciler(globalIdempotencyStore);
  }

  async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    console.log('[Worker Engine] Initializing resilient background queue daemon...');

    // 1. Initial startup reconciliation
    await this.runReconciliation();

    // 2. Start queue polling loop (handles publishing & ingestion jobs)
    const pollInterval = this.config.pollIntervalMs ?? 10000;
    this.pollTimer = setInterval(() => {
      this.processScheduledDispatches().catch((err) => {
        console.error('[Worker Engine] Error in dispatch loop:', err.message);
      });
    }, pollInterval);

    // 3. Start periodic crash recovery check (every 30 seconds)
    const reconcileInterval = this.config.reconcileIntervalMs ?? 30000;
    this.reconcileTimer = setInterval(() => {
      this.runReconciliation().catch((err) => {
        console.error('[Worker Engine] Error in periodic reconciliation:', err.message);
      });
    }, reconcileInterval);

    // 4. Start scheduled website ingestion sweep (every 5 minutes, skipped in test env)
    if (process.env.NODE_ENV !== 'test') {
      this.websiteSyncTimer = setInterval(() => {
        this.runScheduledWebsiteSync().catch((err) => {
          console.error('[Worker Engine] Error in scheduled website sync:', err.message);
        });
      }, 300000);
      this.websiteSyncTimer.unref?.();

      // 5. Optional WordPress Connector auto-schedule sweep (only for opted-in sites, fail-closed on PAUSE_KEY)
      this.wpConnectorTimer = setInterval(() => {
        this.runWordPressConnectorAutoSchedule().catch((err) => {
          console.error('[Worker Engine] Error in WordPress Connector auto-schedule:', err.message);
        });
      }, 120000);
      this.wpConnectorTimer.unref?.();
    }

    // Slot proposals are read-only. Only the explicit scheduling endpoint may enqueue jobs.

    console.log(`[Worker Engine] Daemon running. Polling queue every ${pollInterval / 1000}s, health audit every ${reconcileInterval / 1000}s.`);
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    if (this.websiteSyncTimer) clearInterval(this.websiteSyncTimer);
    if (this.wpConnectorTimer) clearInterval(this.wpConnectorTimer);
    await closeReconcilerQueues();
    console.log('[Worker Engine] Daemon stopped cleanly.');
  }

  async runScheduledWebsiteSync(): Promise<number> {
    if (process.env.NODE_ENV === 'test') return 0;
    return syncDueWebsites(new Date());
  }

  async runWordPressConnectorAutoSchedule() {
    if (process.env.NODE_ENV === 'test') return null;
    return syncWordPressConnectorAutoSchedule();
  }

  async runReconciliation(): Promise<number> {
    void checkHostedImages();
    const dbRecovered = await reconcileOrphanedJobs();
    const now = new Date();
    const sampleJobs: RecoverableJob[] = [];
    const report = this.reconciler.reconcile(sampleJobs, now);
    if (report.scanned > 0) {
      console.log(`[Worker Reconciler] ${report.scanned} stuck jobs inspected: ${report.recoveredToPublished} published, ${report.requeued} requeued, ${report.markedFailed} failed.`);
    }
    return dbRecovered + report.recoveredToPublished + report.requeued;
  }

  async processScheduledDispatches(): Promise<number> {
    const now = new Date();
    let processedCount = 0;

    for (const pin of this.inMemoryQueue) {
      if (pin.status !== 'SCHEDULED') continue;

      const scheduledTime = new Date(pin.scheduledFor);
      if (scheduledTime <= now) {
        pin.status = 'PUBLISHING' as any;

        const result = await this.dispatcher.dispatch({
          creativeId: pin.creativeId,
          accountId: pin.accountId,
          boardId: pin.boardId,
          title: pin.creative?.title || 'Pin Title',
          description: pin.creative?.description || 'Pin Description',
          link: pin.creative?.destinationUrl || 'https://example.com',
          imageUrl: pin.creative?.imageUrl || 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1',
          altText: pin.creative?.altText ?? undefined,
          dryRun: this.config.dryRunMode ?? true,
        });

        if (result.success) {
          pin.status = 'PUBLISHED' as any;
          pin.publishedAt = new Date().toISOString();
          pin.externalPinId = result.pinId;
          processedCount++;
          console.log(`[Worker Engine] Published pin [${pin.id}] -> Result: ${result.status} (ID: ${result.pinId})`);
        } else {
          pin.status = 'FAILED' as any;
          pin.lastError = result.error || 'Unknown dispatch error';
          console.error(`[Worker Engine] Publish failed for [${pin.id}]: ${result.error}`);
        }
      }
    }

    return processedCount;
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      queueLength: this.inMemoryQueue.length,
      pendingCount: this.inMemoryQueue.filter((p) => p.status === 'SCHEDULED').length,
      publishedCount: this.inMemoryQueue.filter((p) => p.status === 'PUBLISHED').length,
    };
  }
}
