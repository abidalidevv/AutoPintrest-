import { Injectable, UnauthorizedException, BadRequestException, Logger } from '@nestjs/common';
import * as argon2 from 'argon2';
import crypto from 'crypto';
import { UserRole } from '@pinpilot/database';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';
import { DEMO_USER } from '@pinpilot/shared';

export interface AuthenticatedSession {
  userId: string;
  email: string;
  role: UserRole;
  fullName?: string;
  createdAt?: number;
  expiresAt?: number;
}

export interface UserResponseDto {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private sessions = new Map<string, AuthenticatedSession>();
  private readonly revokedTokenHashes = new Set<string>();
  private isSeeded = false;

  constructor(
    private readonly prisma: PrismaService = new PrismaService(),
    private readonly auditService: AuditService = new AuditService(prisma),
  ) {
    this.seedDefaultOwner().catch(() => {});
  }

  async seedDefaultOwner(): Promise<void> {
    if (this.isSeeded) return;

    try {
      // 1. Ensure owner@pinpilot.local exists in PostgreSQL
      const existingOwner = await this.prisma.user.findFirst({
        where: {
          OR: [{ email: 'owner@pinpilot.local' }, { id: DEMO_USER.id }],
        },
      });

      if (!existingOwner) {
        const hash = await this.hashPassword('OwnerSecret2026!');
        await this.prisma.user.create({
          data: {
            id: DEMO_USER.id,
            email: 'owner@pinpilot.local',
            passwordHash: hash,
            fullName: DEMO_USER.fullName,
            role: UserRole.OWNER,
            isActive: true,
          },
        });
        this.logger.log('Seeded owner@pinpilot.local into PostgreSQL.');
      } else if (existingOwner.email === 'owner@pinpilot.local' && existingOwner.fullName === 'Alex Vance (Site Owner)') {
        await this.prisma.user.update({
          where: { id: existingOwner.id },
          data: { fullName: DEMO_USER.fullName },
        });
      } else if (existingOwner.email !== 'owner@pinpilot.local') {
        const hash = await this.hashPassword('OwnerSecret2026!');
        await this.prisma.user.upsert({
          where: { email: 'owner@pinpilot.local' },
          create: {
            email: 'owner@pinpilot.local',
            passwordHash: hash,
            fullName: DEMO_USER.fullName,
            role: UserRole.OWNER,
            isActive: true,
          },
          update: {},
        });
      }
      this.isSeeded = true;
    } catch {
      // DB might be initializing or already seeded
    }
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
  }

  async verifyPassword(password: string, hash: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async login(
    email: string,
    password: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ token: string; user: UserResponseDto }> {
    if (!this.isSeeded) {
      await this.seedDefaultOwner();
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      this.logger.warn(`Failed login attempt: email '${normalizedEmail}' not found.`);
      throw new UnauthorizedException('Invalid email or password credentials.');
    }

    if (!user.isActive) {
      this.logger.warn(`Failed login attempt: account '${normalizedEmail}' is disabled.`);
      throw new UnauthorizedException('Account is disabled. Contact your administrator.');
    }

    const isMatch = await this.verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      this.logger.warn(`Failed login attempt: incorrect password for '${normalizedEmail}'.`);
      throw new UnauthorizedException('Invalid email or password credentials.');
    }

    // Generate high-entropy 256-bit cryptographically random raw token (64 hex characters)
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = Date.now();
    const expiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000); // 7 days

    // Store in PostgreSQL sessions table
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
        expiresAt,
      },
    });

    // Cache in memory for O(1) fast lookups while pruning expired / oversized entries
    const sessionData: AuthenticatedSession = {
      userId: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      createdAt: now,
      expiresAt: expiresAt.getTime(),
    };
    if (this.sessions.size >= 5000) {
      for (const [k, s] of this.sessions.entries()) {
        if (s.expiresAt && now > s.expiresAt) this.sessions.delete(k);
        if (this.sessions.size < 4500) break;
      }
      if (this.sessions.size >= 5000) {
        const oldestKey = this.sessions.keys().next().value;
        if (oldestKey) this.sessions.delete(oldestKey);
      }
    }
    this.sessions.set(rawToken, sessionData);

    this.auditService.logAction({
      userId: user.id,
      action: 'USER_LOGIN_SUCCESS',
      resourceType: 'AUTH',
      resourceId: user.id,
      ipAddress,
      userAgent,
      diffJson: { email: user.email, expiresAt: expiresAt.toISOString() },
    });

    return {
      token: rawToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        isActive: user.isActive,
      },
    };
  }

  /**
   * Synchronous session validation for in-memory cache and unit test backwards-compatibility
   */
  validateSession(rawToken: string): AuthenticatedSession {
    if (!rawToken || typeof rawToken !== 'string') {
      throw new UnauthorizedException('Authentication session cookie or token required.');
    }

    const session = this.sessions.get(rawToken);
    if (!session) {
      throw new UnauthorizedException('Session expired or invalidated. Please sign in again.');
    }

    if (session.expiresAt && Date.now() > session.expiresAt) {
      this.sessions.delete(rawToken);
      throw new UnauthorizedException('Session has expired. Please sign in again.');
    }

    return session;
  }

  /**
   * Async session validation with PostgreSQL fallback for cross-process and post-restart sessions
   */
  async validateSessionAsync(rawToken: string): Promise<AuthenticatedSession> {
    if (!rawToken || typeof rawToken !== 'string') {
      throw new UnauthorizedException('Authentication session cookie or token required.');
    }

    // Check in-memory cache first
    const cached = this.sessions.get(rawToken);
    if (cached) {
      if (cached.expiresAt && Date.now() > cached.expiresAt) {
        this.sessions.delete(rawToken);
        throw new UnauthorizedException('Session has expired. Please sign in again.');
      }
      return cached;
    }

    // Query database
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    if (this.revokedTokenHashes.has(tokenHash)) {
      throw new UnauthorizedException('Session expired or invalidated. Please sign in again.');
    }

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session) {
      throw new UnauthorizedException('Session expired or invalidated. Please sign in again.');
    }

    if (session.expiresAt.getTime() < Date.now()) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      throw new UnauthorizedException('Session has expired. Please sign in again.');
    }

    if (!session.user.isActive) {
      throw new UnauthorizedException('Account is disabled. Please contact your administrator.');
    }

    const sessionData: AuthenticatedSession = {
      userId: session.user.id,
      email: session.user.email,
      role: session.user.role,
      fullName: session.user.fullName,
      createdAt: session.createdAt.getTime(),
      expiresAt: session.expiresAt.getTime(),
    };

    // Cache in memory
    this.sessions.set(rawToken, sessionData);

    return sessionData;
  }

  revokeSession(rawToken: string, userId?: string): Promise<void> {
    if (!rawToken) return Promise.resolve();

    this.sessions.delete(rawToken);

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    this.revokedTokenHashes.add(tokenHash);

    const deletePromise = this.prisma.session
      .deleteMany({ where: { tokenHash } })
      .finally(() => {
        // Keep in revoked set briefly to prevent race conditions
        setTimeout(() => this.revokedTokenHashes.delete(tokenHash), 10000);
      });

    if (userId) {
      this.auditService.logAction({
        userId,
        action: 'USER_LOGOUT',
        resourceType: 'AUTH',
        resourceId: userId,
      });
    }

    return deletePromise as any;
  }

  async registerUser(
    email: string,
    password: string,
    fullName: string,
    role: UserRole = UserRole.EDITOR,
  ): Promise<UserResponseDto> {
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      throw new BadRequestException(`A user with email '${normalizedEmail}' already exists.`);
    }

    const passwordHash = await this.hashPassword(password);
    const user = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        fullName,
        role,
        isActive: true,
      },
    });

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
    };
  }

  async getUserById(userId: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
    };
  }
}
