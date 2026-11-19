import { WorkerEngine } from './worker-engine.js';

async function startWorker() {
  console.log('========================================================');
  console.log('  PinPilot AI — Background Worker Process Initialized   ');
  console.log('========================================================');

  const engine = new WorkerEngine({
    pollIntervalMs: 5000, // Check queues every 5 seconds
    reconcileIntervalMs: 180000, // Reconcile orphans every 3 minutes
    dryRunMode: process.env.PINTEREST_DRY_RUN !== 'false',
  });

  await engine.start();

  console.log('[Worker] Connected to active queue consumer.');
  console.log('[Worker] Active Queues:');
  console.log('  - website-ingestion (RSS/WP scanners)');
  console.log('  - ai-content-studio (Concept synthesis & Satori render)');
  console.log('  - pinterest-publisher (Rate-limited, idempotent dispatch)');
  console.log('  - analytics-sync (GA4 & AdSense daily sync)');
  console.log('[Worker] Worker daemon is ready and listening for jobs...');

  // Graceful shutdown listeners
  const shutdown = async (signal: string) => {
    console.log(`\n[Worker] Received ${signal}. Shutting down worker daemon cleanly...`);
    await engine.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startWorker().catch((err) => {
  console.error('[Worker Fatal Error]', err);
  process.exit(1);
});
