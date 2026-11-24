import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';

export interface AuditLogEntry {
  id: string;
  userId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  diffJson?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  timestamp: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);
  private inMemoryLogs: AuditLogEntry[] = [];

  constructor(private readonly prisma: PrismaService = new PrismaService()) {}

  logAction(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
    const record: AuditLogEntry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };

    this.inMemoryLogs.unshift(record);
    if (this.inMemoryLogs.length > 500) {
      this.inMemoryLogs.pop();
    }

    // Persist to PostgreSQL asynchronously without blocking the call
    this.prisma.auditLog
      .create({
        data: {
          userId: entry.userId || null,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId || null,
          diffJson: entry.diffJson ? entry.diffJson : undefined,
          ipAddress: entry.ipAddress || null,
          userAgent: entry.userAgent || null,
        },
      })
      .catch((err) => {
        this.logger.warn(`Failed to persist audit log: ${err?.message}`);
      });

    return record;
  }

  getRecentLogs(limit = 50): AuditLogEntry[] {
    return this.inMemoryLogs.slice(0, limit);
  }

  async getLogsFromDb(userId?: string, limit = 50) {
    return this.prisma.auditLog.findMany({
      where: userId ? { userId } : {},
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100),
    });
  }
}
