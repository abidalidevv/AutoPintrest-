import { Controller, Get, Post, Patch, Param, Body, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_CREATIVES, PinCreativeDto, PinStatus } from '@pinpilot/shared';

@ApiTags('Creatives & Review')
@Controller('creatives')
export class CreativesController {
  private creatives = [...DEMO_CREATIVES];

  @Get()
  @ApiOperation({ summary: 'List creatives with status filter' })
  findAll(@Query('status') status?: string) {
    let result = this.creatives;
    if (status) {
      result = result.filter((c) => c.status === status);
    }
    return { data: result, total: result.length };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get creative by ID' })
  findOne(@Param('id') id: string) {
    return this.creatives.find((c) => c.id === id) || this.creatives[0];
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve creative for scheduling' })
  approve(@Param('id') id: string) {
    const creative = this.creatives.find((c) => c.id === id);
    if (creative) {
      creative.status = PinStatus.APPROVED;
    }
    return { success: true, creative };
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject creative' })
  reject(@Param('id') id: string, @Body() body: { reason?: string }) {
    const creative = this.creatives.find((c) => c.id === id);
    if (creative) {
      creative.status = PinStatus.REJECTED;
      creative.rejectionReason = body.reason || 'Operator rejected';
    }
    return { success: true, creative };
  }

  @Post('bulk-action')
  @ApiOperation({ summary: 'Bulk approve or reject' })
  bulkAction(@Body() body: { action: 'APPROVE' | 'REJECT'; ids: string[] }) {
    for (const id of body.ids) {
      const creative = this.creatives.find((c) => c.id === id);
      if (creative) {
        if (body.action === 'APPROVE') creative.status = PinStatus.APPROVED;
        if (body.action === 'REJECT') creative.status = PinStatus.REJECTED;
      }
    }
    return { success: true, updatedCount: body.ids.length };
  }
}
