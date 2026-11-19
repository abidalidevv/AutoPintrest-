import { Controller, Post, Get, Body, Res, Req, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { Response, Request } from 'express';
import { DEMO_USER } from '@pinpilot/shared';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  @Post('login')
  @ApiOperation({ summary: 'Owner authentication' })
  login(@Body() body: any, @Res({ passthrough: true }) res: Response) {
    // In M1, accepts credentials or demo mode and sets secure cookie
    res.cookie('pinpilot_session', 'demo_session_token_12345', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return {
      success: true,
      user: DEMO_USER,
    };
  }

  @Post('logout')
  @ApiOperation({ summary: 'End session' })
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('pinpilot_session');
    return { success: true, message: 'Logged out successfully.' };
  }

  @Get('me')
  @ApiOperation({ summary: 'Current user profile' })
  getMe(@Req() req: Request) {
    return {
      user: DEMO_USER,
    };
  }
}
