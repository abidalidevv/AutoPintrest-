import { Injectable } from '@nestjs/common';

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
  private logs: AuditLogEntry[] = [];

  logAction(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
    const record: AuditLogEntry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.logs.unshift(record);
    if (this.logs.length > 500) {
      this.logs.pop();
    }
    return record;
  }

  getRecentLogs(limit = 50): AuditLogEntry[] {
    return this.logs.slice(0, limit);
  }
}
