import { Controller, Get, Post, Param, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DEMO_SCHEDULED_PINS, ScheduledPinDto } from '@pinpilot/shared';

@ApiTags('Publishing & Scheduler')
@Controller('publishing')
export class PublishingController {
  private scheduledPins = [...DEMO_SCHEDULED_PINS];
  private isPausedAll = false;

  @Get('queue')
  @ApiOperation({ summary: 'Get active publishing queue' })
  getQueue() {
    return {
      isPausedAll: this.isPausedAll,
      data: this.scheduledPins,
      total: this.scheduledPins.length,
    };
  }

  @Get('calendar')
  @ApiOperation({ summary: 'Get calendar slot preview' })
  getCalendar() {
    return {
      scheduledSlots: this.scheduledPins.map((p) => ({
        id: p.id,
        scheduledFor: p.scheduledFor,
        title: p.creative?.title || 'Pin Creative',
        boardName: p.boardName,
        status: p.status,
      })),
    };
  }

  @Post('pause-all')
  @ApiOperation({ summary: 'Global emergency pause' })
  pauseAll() {
    this.isPausedAll = true;
    return { success: true, message: 'All publishing dispatches suspended globally.' };
  }

  @Post('resume-all')
  @ApiOperation({ summary: 'Resume global publishing' })
  resumeAll() {
    this.isPausedAll = false;
    return { success: true, message: 'Global publishing dispatches resumed.' };
  }

  @Post('export-pack')
  @ApiOperation({ summary: 'Generate ZIP + CSV export pack' })
  exportPack() {
    return {
      success: true,
      downloadUrl: '/exports/pinpilot-export-pack-demo.zip',
      csvUrl: '/exports/pinpilot-pins-bulk-schedule.csv',
      itemCount: this.scheduledPins.length,
    };
  }
}
