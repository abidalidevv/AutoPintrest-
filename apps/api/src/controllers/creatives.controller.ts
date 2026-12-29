import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { CreativesService } from '../services/creatives.service.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import {
  CreateCreativeDto,
  UpdateCreativeDto,
  RejectCreativeDto,
  BulkActionDto,
  CreativeQueryDto,
  PreviewRenderDto,
} from '../dto/creative.dto.js';

@ApiTags('Creatives & Review')
@Controller('creatives')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class CreativesController {
  constructor(private readonly creativesService: CreativesService) { }

  @Get()
  @ApiOperation({ summary: 'List and search creatives with pagination, filtering, and sorting' })
  async findAll(
    @Query() query: CreativeQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.findByUser(user.id, query);
  }

  @Post('bulk-select')
  @ApiOperation({ summary: 'Bulk select creatives for publishing' })
  async bulkSelect(
    @Body() body: { ids: string[] } | string[],
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const ids = Array.isArray(body) ? body : (body?.ids ?? []);
    return this.creativesService.bulkSelect(ids, user.id);
  }

  @Post('bulk-action')
  @ApiOperation({ summary: 'Bulk approve, reject, review, select, archive, or regenerate creatives' })
  async bulkAction(
    @Body() body: BulkActionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.bulkAction(body.ids, body.action, user.id, body.reason);
  }

  @Get('asset-inventory')
  assetInventory(@CurrentUser() user: AuthenticatedUser, @Query('after') after?: string) {
    return this.creativesService.assetInventory(user.id, after);
  }

  @Post('preview-render')
  @ApiOperation({ summary: 'Render isolated Studio preview using website brand kit preset' })
  previewRender(
    @Body() body: PreviewRenderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.previewRender(body, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get creative by ID with relations and ownership validation' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.findById(id, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update creative metadata (title, description, destinationUrl, altText)' })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateCreativeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.update(id, body, user.id);
  }

  @Post(':id/review')
  @ApiOperation({ summary: 'Mark creative as reviewed' })
  async review(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.review(id, user.id);
  }

  @Post(':id/select')
  @ApiOperation({ summary: 'Select creative for publishing' })
  async select(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.select(id, user.id);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve creative for scheduling' })
  async approve(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.approve(id, user.id);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject creative with reason' })
  async reject(
    @Param('id') id: string,
    @Body() body: RejectCreativeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.reject(id, body?.reason, user.id);
  }

  @Post(':id/archive')
  @ApiOperation({ summary: 'Archive unwanted creative' })
  async archive(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.archive(id, user.id);
  }

  @Post(':id/regenerate')
  @ApiOperation({ summary: 'Request regeneration for creative' })
  async regenerate(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.creativesService.regenerate(id, user.id);
  }
}
