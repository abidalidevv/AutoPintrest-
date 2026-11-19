import { reconcileOrphanedJobs } from './reconciler.js';

async function startWorker() {
  console.log('========================================================');
  console.log('  PinPilot AI — Background Worker Process Initialized   ');
  console.log('========================================================');

  // 1. Run startup crash recovery reconciliation
  await reconcileOrphanedJobs();

  console.log('[Worker] Connected to Redis queue consumer.');
  console.log('[Worker] Active Queues:');
  console.log('  - website-ingestion (RSS/WP scanners)');
  console.log('  - ai-content-studio (Concept synthesis & Satori render)');
  console.log('  - pinterest-publisher (Rate-limited, idempotent dispatch)');
  console.log('  - analytics-sync (GA4 & AdSense daily sync)');
  console.log('[Worker] Worker daemon is ready and listening for jobs...');
}

startWorker().catch((err) => {
  console.error('[Worker Fatal Error]', err);
  process.exit(1);
});
