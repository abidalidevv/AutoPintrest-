import { Controller, Get, Post, Param, UseGuards, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { PrismaService } from '../common/prisma.service.js';

@ApiTags('Automation Rules')
@Controller('automation-rules')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class AutomationController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'List all automation rules owned by authenticated user' })
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    const rules = await this.prisma.automationRule.findMany({
      where: { campaign: { userId: user.id } },
      include: {
        campaign: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return { data: rules, total: rules.length };
  }

  @Post(':id/toggle')
  @ApiOperation({ summary: 'Toggle rule active state' })
  async toggle(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const rule = await this.prisma.automationRule.findUnique({
      where: { id },
      include: { campaign: true },
    });

    if (!rule || rule.campaign.userId !== user.id) {
      throw new NotFoundException(`Automation rule '${id}' not found.`);
    }

    const updated = await this.prisma.automationRule.update({
      where: { id },
      data: { isEnabled: !rule.isEnabled },
    });

    return { success: true, rule: updated };
  }

  @Post(':id/run')
  @ApiOperation({ summary: 'Execute rule manually once' })
  async runOnce(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const rule = await this.prisma.automationRule.findUnique({
      where: { id },
      include: { campaign: true },
    });

    if (!rule || rule.campaign.userId !== user.id) {
      throw new NotFoundException(`Automation rule '${id}' not found.`);
    }

    const updated = await this.prisma.automationRule.update({
      where: { id },
      data: { runCount: { increment: 1 } },
    });

    return {
      success: true,
      message: `Rule '${updated.name}' triggered successfully.`,
      executedAt: new Date().toISOString(),
    };
  }
}
