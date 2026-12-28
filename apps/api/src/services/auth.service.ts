import { Injectable, UnauthorizedException, BadRequestException, Logger } from '@nestjs/common';
import * as argon2 from 'argon2';
import crypto from 'crypto';
import { UserRole } from '@pinpilot/database';
import { PrismaService } from '../common/prisma.service.js';
import { AuditService } from './audit.service.js';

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
  private readonly revokedTokenHashes = new Set<string>();

  constructor(
    private readonly prisma: PrismaService = new PrismaService(),
    private readonly auditService: AuditService = new AuditService(prisma),
  ) {}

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

  validateSession(rawToken: string): Promise<AuthenticatedSession> {
    return this.validateSessionAsync(rawToken);
  }

  async validateSessionAsync(rawToken: string): Promise<AuthenticatedSession> {
    if (!rawToken || typeof rawToken !== 'string') {
      throw new UnauthorizedException('Authentication session cookie or token required.');
    }

    // Consult PostgreSQL on every authenticated request, including role and active status.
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


    return sessionData;
  }

  revokeSession(rawToken: string, userId?: string): Promise<void> {
    if (!rawToken) return Promise.resolve();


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
