import { PrismaClient } from '@prisma/client';

export * from '@prisma/client';
export * from './dispatch.js';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export * from './pinterest-token.js';

export * from './reservations.js';

export * from './ingestion.js';
