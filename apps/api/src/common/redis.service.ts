import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

const queues = new Map<string, Queue>();
let sharedRedisClient: Redis | null = null;

export function getRedisConnectionConfig() {
  return {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    maxRetriesPerRequest: null,
  };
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
