import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { getRedisConnectionOptions } from '@pinpilot/config';
import { globalCircuitBreaker, type CircuitStatus } from '@pinpilot/integrations';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

const queues = new Map<string, Queue>();
let sharedRedisClient: Redis | null = null;
const CIRCUIT_REDIS_PREFIX = 'pinpilot:circuit:';

export function getRedisConnectionConfig() {
  return getRedisConnectionOptions();
}

/**
 * Returns a persistent shared Redis client without creating per-request TCP churn.
 */
export async function getSharedRedis(): Promise<Redis | null> {
  if (process.env.NODE_ENV === 'test') return null;

  if (!sharedRedisClient || sharedRedisClient.status === 'end') {
    sharedRedisClient = new Redis({
      ...getRedisConnectionConfig(),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
    });
    sharedRedisClient.on('error', () => {
      // Suppress unhandled error events when Redis is temporarily offline
    });
  }

  if (sharedRedisClient.status === 'wait') {
    try {
      await sharedRedisClient.connect();
    } catch {
      return null;
    }
  }

  if (sharedRedisClient.status === 'ready') {
    globalCircuitBreaker.attachSyncAdapter({
      publish: async (key: string, status: CircuitStatus) => {
        await sharedRedisClient?.set(`${CIRCUIT_REDIS_PREFIX}${key}`, JSON.stringify(status), 'EX', 900);
      },
      read: async (key: string) => {
        const raw = await sharedRedisClient?.get(`${CIRCUIT_REDIS_PREFIX}${key}`);
        return raw ? (JSON.parse(raw) as CircuitStatus) : null;
      },
      remove: async (key: string) => {
        await sharedRedisClient?.del(`${CIRCUIT_REDIS_PREFIX}${key}`);
      },
    });
  }

  return sharedRedisClient.status === 'ready' ? sharedRedisClient : null;
}

/**
 * Returns a persistent shared BullMQ Queue instance per queue name.
 */
export function getSharedQueue(name: string): Queue {
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, {
      connection: getRedisConnectionConfig(),
    });
    queues.set(name, queue);
  }
  return queue;
}

// The database intent already committed. A late acknowledgement is safe because
// recovery submits the same stable BullMQ job ID.
export async function awaitHandoff<T>(pending: Promise<T>, timeoutMs = 3000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Queue acknowledgement pending')), timeoutMs);
    })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function closeSharedRedisResources(): Promise<void> {
  for (const queue of queues.values()) {
    await queue.close().catch(() => {});
  }
  queues.clear();

  if (sharedRedisClient) {
    await sharedRedisClient.quit().catch(() => {});
    sharedRedisClient = null;
  }
}

@Injectable()
export class RedisService implements OnModuleDestroy {
  getQueue(name: string): Queue {
    return getSharedQueue(name);
  }

  async getClient(): Promise<Redis | null> {
    return getSharedRedis();
  }

  async ping(): Promise<boolean> {
    const client = await getSharedRedis();
    if (!client) return false;
    try {
      return (await client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await closeSharedRedisResources();
  }
}
