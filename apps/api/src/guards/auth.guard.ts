import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../services/auth.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token =
      request.cookies?.pinpilot_session ||
      request.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!token) {
      throw new UnauthorizedException('Authentication required. Missing session cookie or Bearer token.');
    }

    const session = this.authService.validateSessionAsync
      ? await this.authService.validateSessionAsync(token)
      : await this.authService.validateSession(token);
    request.user = {
      id: session.userId,
      email: session.email,
      role: session.role,
      fullName: session.fullName,
    };

    return true;
  }
}
