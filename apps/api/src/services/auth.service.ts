import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import * as argon2 from 'argon2';
import crypto from 'crypto';
import { UserDto, UserRole, DEMO_USER } from '@pinpilot/shared';

export interface SessionData {
  userId: string;
  email: string;
  role: UserRole;
  createdAt: number;
  expiresAt: number;
}

@Injectable()
export class AuthService {
  // In-memory sessions store (backed by Redis in M6)
  private sessions = new Map<string, SessionData>();
  private users = new Map<string, { id: string; email: string; passwordHash: string; fullName: string; role: UserRole }>();
  private isSeeded = false;

  constructor() {
    // Seed on startup
    this.seedDefaultOwner().catch(() => {});
  }

  async seedDefaultOwner() {
    if (this.isSeeded) return;
    const defaultHash = await argon2.hash('OwnerSecret2026!', {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    this.users.set('owner@pinpilot.local', {
      id: DEMO_USER.id,
      email: DEMO_USER.email,
      passwordHash: defaultHash,
      fullName: DEMO_USER.fullName,
      role: UserRole.OWNER,
    });
    this.isSeeded = true;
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

  async login(email: string, password: string): Promise<{ token: string; user: UserDto }> {
    if (!this.isSeeded) {
      await this.seedDefaultOwner();
    }

    const user = this.users.get(email.toLowerCase());
    if (!user) {
      throw new UnauthorizedException('Invalid email or password credentials.');
    }

    const isValid = await this.verifyPassword(password, user.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid email or password credentials.');
    }

    // Generate high-entropy 256-bit session token
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const expiresAt = now + 7 * 24 * 60 * 60 * 1000; // 7 days

    this.sessions.set(token, {
      userId: user.id,
      email: user.email,
      role: user.role,
      createdAt: now,
      expiresAt,
    });

    const userDto: UserDto = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: true,
    };

    return { token, user: userDto };
  }

  validateSession(token: string): SessionData {
    if (!token) {
      throw new UnauthorizedException('Authentication session cookie required.');
    }

    const session = this.sessions.get(token);
    if (!session) {
      // In development fallback, if demo token is used
      if (token === 'demo_session_token_12345') {
        return {
          userId: DEMO_USER.id,
          email: DEMO_USER.email,
          role: UserRole.OWNER,
          createdAt: Date.now(),
          expiresAt: Date.now() + 86400000,
        };
      }
      throw new UnauthorizedException('Session expired or invalidated. Please sign in again.');
    }

    if (Date.now() > session.expiresAt) {
      this.sessions.delete(token);
      throw new UnauthorizedException('Session expired.');
    }

    return session;
  }

  revokeSession(token: string): void {
    this.sessions.delete(token);
  }

  async registerUser(email: string, password: string, fullName: string, role = UserRole.EDITOR): Promise<UserDto> {
    const lowerEmail = email.toLowerCase();
    if (!this.isSeeded) {
      await this.seedDefaultOwner();
    }

    if (this.users.has(lowerEmail)) {
      throw new BadRequestException('A user with this email already exists.');
    }

    const passwordHash = await this.hashPassword(password);
    const id = `usr_${crypto.randomUUID()}`;

    this.users.set(lowerEmail, {
      id,
      email: lowerEmail,
      passwordHash,
      fullName,
      role,
    });

    return {
      id,
      email: lowerEmail,
      fullName,
      role,
      isActive: true,
    };
  }
}
