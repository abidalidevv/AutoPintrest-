import { Controller, Get, Post, Patch, Param, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_AUTOMATION_RULES, AutomationRuleDto } from '@pinpilot/shared';

@ApiTags('Automation Rules')
@Controller('automation-rules')
export class AutomationController {
  private rules = [...DEMO_AUTOMATION_RULES];

  @Get()
  @ApiOperation({ summary: 'List all automation rules' })
  findAll() {
    return { data: this.rules, total: this.rules.length };
  }

  @Post(':id/toggle')
  @ApiOperation({ summary: 'Toggle rule active state' })
  toggle(@Param('id') id: string) {
    const rule = this.rules.find((r) => r.id === id);
    if (rule) {
      rule.isEnabled = !rule.isEnabled;
    }
    return { success: true, rule };
  }

  @Post(':id/run')
  @ApiOperation({ summary: 'Execute rule manually once' })
  runOnce(@Param('id') id: string) {
    const rule = this.rules.find((r) => r.id === id);
    if (rule) rule.runCount++;
    return {
      success: true,
      message: `Rule '${rule?.name}' triggered successfully.`,
      executedAt: new Date().toISOString(),
    };
  }
}
