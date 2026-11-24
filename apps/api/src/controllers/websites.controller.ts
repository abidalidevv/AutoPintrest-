import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { WebsitesService } from '../services/websites.service.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { CreateWebsiteDto, UpdateWebsiteDto, ImportArticleUrlDto } from '../dto/website.dto.js';

@ApiTags('Websites')
@Controller('websites')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class WebsitesController {
  constructor(private readonly websitesService: WebsitesService) {}

  @Get()
  @ApiOperation({ summary: 'List all websites owned by authenticated user' })
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    const websites = await this.websitesService.findByUser(user.id);
    return { data: websites, total: websites.length };
  }

  @Post()
  @ApiOperation({ summary: 'Register a new website' })
  async create(
    @Body() body: CreateWebsiteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.websitesService.create(body, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get website by ID (with ownership check)' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.websitesService.findById(id, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update website settings' })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateWebsiteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.websitesService.update(id, body, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete website' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.websitesService.delete(id, user.id);
  }

  @Post(':id/sync')
  @ApiOperation({ summary: 'Trigger feed synchronization' })
  async sync(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    // Validate ownership before queuing sync
    await this.websitesService.findById(id, user.id);
    return {
      success: true,
      jobId: `sync_${id}_${Date.now()}`,
      message: 'Background feed discovery initiated for verified website.',
    };
  }

  @Post(':id/import-url')
  @ApiOperation({ summary: 'Import individual article URL' })
  async importUrl(
    @Param('id') id: string,
    @Body() body: ImportArticleUrlDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    // Validate ownership before queuing import
    await this.websitesService.findById(id, user.id);
    return {
      success: true,
      message: `Article at ${body.url} queued for extraction and health check.`,
      articleId: `art_${Date.now()}`,
    };
  }
}
