import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsObject } from 'class-validator';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { PrismaService } from '../common/prisma.service.js';
import { PinStatus } from '@pinpilot/database';

export class CreateAutomationRuleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  campaignId!: string;

  @ApiProperty({ example: 'Promote High-Score Drafts' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'QUALITY_GATE_PROMOTION' })
  @IsString()
  @IsNotEmpty()
  ruleType!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  configJson?: Record<string, any>;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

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

  @Post()
  @ApiOperation({ summary: 'Create a campaign automation rule' })
  async create(
    @Body() body: CreateAutomationRuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: body.campaignId },
    });

    if (!campaign || campaign.userId !== user.id) {
      throw new ForbiddenException('Access denied: Target campaign does not belong to your account.');
    }

    const created = await this.prisma.automationRule.create({
      data: {
        campaignId: campaign.id,
        name: body.name.trim(),
        triggerEvent: body.ruleType.trim(),
        conditionsJson: (body.configJson || { minQualityScore: campaign.qualityThreshold || 80 }) as any,
        actionsJson: { strategy: body.ruleType.trim(), targetStatus: 'REVIEWED' } as any,
        isEnabled: body.isEnabled ?? true,
      },
      include: {
        campaign: { select: { id: true, name: true } },
      },
    });

    return { success: true, rule: created };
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
  @ApiOperation({ summary: 'Execute rule evaluation against campaign creatives once' })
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

    const startTime = Date.now();
    const cfg = (rule.conditionsJson as Record<string, any>) || {};
    const actionsCfg = (rule.actionsJson as Record<string, any>) || {};
    const minScore = typeof cfg.minQualityScore === 'number' ? cfg.minQualityScore : rule.campaign.qualityThreshold || 80;
    let affectedCount = 0;

    if (rule.triggerEvent === 'QUALITY_GATE_PROMOTION' || rule.triggerEvent === 'AUTO_APPROVE_THRESHOLD') {
      const targetStatus =
        actionsCfg.targetStatus === 'APPROVED' && rule.campaign.approvalMode !== 'MANUAL_REVIEW'
          ? PinStatus.APPROVED
          : PinStatus.REVIEWED;

      const promoted = await this.prisma.pinCreative.updateMany({
        where: {
          campaignId: rule.campaignId,
          status: PinStatus.DRAFT,
          qualityScore: { gte: minScore },
        },
        data: { status: targetStatus },
      });
      affectedCount = promoted.count;
    } else if (rule.triggerEvent === 'LOW_QUALITY_QUARANTINE') {
      const quarantined = await this.prisma.pinCreative.updateMany({
        where: {
          campaignId: rule.campaignId,
          status: { in: [PinStatus.DRAFT, PinStatus.NEEDS_REVIEW] },
          qualityScore: { lt: minScore },
        },
        data: { status: PinStatus.REGENERATE_REQUIRED },
      });
      affectedCount = quarantined.count;
    }

    const updated = await this.prisma.automationRule.update({
      where: { id },
      data: { runCount: { increment: 1 } },
    });

    await this.prisma.automationRun.create({
      data: {
        ruleId: id,
        triggerData: { manual: true, userId: user.id } as any,
        outcome: `Processed ${affectedCount} creative(s)`,
        status: 'COMPLETED',
        durationMs: Math.max(1, Date.now() - startTime),
        completedAt: new Date(),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'AUTOMATION_RULE_EXECUTED',
        resourceType: 'CAMPAIGN',
        resourceId: rule.campaignId,
        diffJson: { ruleId: id, triggerEvent: rule.triggerEvent, affectedCount },
      },
    });

    return {
      success: true,
      affectedCount,
      message: `Rule '${updated.name}' executed cleanly (${affectedCount} creative(s) processed).`,
      executedAt: new Date().toISOString(),
    };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an automation rule' })
  async remove(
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

    await this.prisma.automationRule.delete({ where: { id } });
    return { success: true, message: `Automation rule '${rule.name}' deleted.` };
  }
}
