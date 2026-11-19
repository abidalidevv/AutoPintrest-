import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../services/auth.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const token =
      request.cookies?.pinpilot_session ||
      request.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!token) {
      throw new UnauthorizedException('Authentication required. Missing pinpilot_session cookie.');
    }

    const session = this.authService.validateSession(token);
    request.user = {
      id: session.userId,
      email: session.email,
      role: session.role,
    };

    return true;
  }
}
