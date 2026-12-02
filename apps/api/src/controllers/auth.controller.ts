import { Controller, Post, Get, Body, Res, Req, UseGuards, HttpStatus, HttpCode, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import type { Response, Request } from 'express';
import { AuthService } from '../services/auth.service.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { LoginDto, RegisterUserDto } from '../dto/auth.dto.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user with email and password' })
  @ApiResponse({ status: 200, description: 'Authentication successful' })
  @ApiResponse({ status: 401, description: 'Invalid credentials or disabled account' })
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'] as string;

    const { token, user } = await this.authService.login(
      body.email,
      body.password,
      ipAddress,
      userAgent,
    );

    const isHttpsOrigin = (process.env.APP_URL || '').startsWith('https://');
    res.cookie('pinpilot_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production' && isHttpsOrigin,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    // Do not expose raw session token in JSON response body (HttpOnly cookie is set)
    return {
      success: true,
      user,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @ApiCookieAuth()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Invalidate current session' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const token =
      req.cookies?.pinpilot_session ||
      req.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (token) {
      await this.authService.revokeSession(token, user?.id);
    }

    res.clearCookie('pinpilot_session', { path: '/' });
    return { success: true, message: 'Logged out successfully.' };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiCookieAuth()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get profile of authenticated user' })
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    const profile = await this.authService.getUserById(user.id);
    return {
      user: profile,
    };
  }

  @Post('register')
  @UseGuards(AuthGuard)
  @ApiCookieAuth()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Register a new operator or editor account (Owner only)' })
  async register(
    @Body() body: RegisterUserDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    if (currentUser.role !== 'OWNER') {
      throw new ForbiddenException('Only system owners may register new accounts.');
    }
    const user = await this.authService.registerUser(
      body.email,
      body.password,
      body.fullName,
    );
    return {
      success: true,
      user,
    };
  }
}
