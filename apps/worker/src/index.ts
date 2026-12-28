import { assertRuntimeSecrets } from '@pinpilot/config';
import { WorkerEngine } from './worker-engine.js';
import { GenerationProcessor } from './generation-processor.js';
import { PublishingProcessor } from './publishing-processor.js';
import { AnalyticsProcessor } from './analytics-processor.js';

export * from './generation-processor.js';
export * from './publishing-processor.js';
export * from './analytics-processor.js';

async function startWorker() {
  assertRuntimeSecrets();
  console.log('========================================================');
  console.log('  PinPilot AI — Background Worker Process Initialized   ');
  console.log('========================================================');

  const engine = new WorkerEngine({
    pollIntervalMs: 5000,
    reconcileIntervalMs: 30000,
    dryRunMode: process.env.PINTEREST_DRY_RUN !== 'false',
  });

  await engine.start();

  const generationProcessor = new GenerationProcessor();
  generationProcessor.start();

  const publishingProcessor = new PublishingProcessor();
  publishingProcessor.start();

  const analyticsProcessor = new AnalyticsProcessor();
  analyticsProcessor.start();

  console.log('[Worker] Connected to active queue consumers:');
  console.log('  - pin-generation (BullMQ Bulk AI synthesis & 1000x1500 PNG render)');
  console.log('  - pin-publishing (BullMQ Rate-limited, idempotent Pinterest v5 dispatch)');
  console.log('  - analytics-sync (BullMQ Pinterest, GA4, AdSense reconciliation)');
  console.log('[Worker] Worker daemon is ready and listening for jobs...');

  // Graceful shutdown listeners
  const shutdown = async (signal: string) => {
    console.log(`\n[Worker] Received ${signal}. Shutting down worker daemon cleanly...`);
    await engine.stop();
    await generationProcessor.stop();
    await publishingProcessor.stop();
    await analyticsProcessor.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startWorker().catch((err) => {
  console.error('[Worker Fatal Error]', err);
  process.exit(1);
});
