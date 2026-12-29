import { Controller, Get, Post, Patch, Delete, Param, Body, Headers, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { WebsitesService } from '../services/websites.service.js';
import { WordPressConnectorService } from '../services/wordpress-connector.service.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { CreateWebsiteDto, UpdateWebsiteDto, UpdateBrandKitDto, ImportArticleUrlDto, ProbeUrlDto, AutoDetectWebsiteDto, BulkImportWebsitesDto, ConfigureWordPressConnectorDto, PushWordPressConnectorDto } from '../dto/website.dto.js';

@ApiTags('Websites')
@Controller('websites')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class WebsitesController {
  constructor(
    private readonly websitesService: WebsitesService,
    private readonly wpConnectorService: WordPressConnectorService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all websites owned by authenticated user' })
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    const websites = await this.websitesService.findByUser(user.id);
    return { data: websites, total: websites.length };
  }

  @Post('probe-url')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Probe a URL live with SSRF protection to check reachability' })
  async probeUrl(@Body() body: ProbeUrlDto) {
    return this.websitesService.probeUrl(body.url);
  }

  @Post('auto-detect')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Auto-detect site name, RSS feed, XML sitemap, and WP REST API from a domain URL' })
  async autoDetect(@Body() body: AutoDetectWebsiteDto) {
    return this.websitesService.autoDetect(body.url);
  }

  @Post('bulk-import')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk auto-detect and register up to 100 websites' })
  async bulkImport(@Body() body: BulkImportWebsitesDto, @CurrentUser() user: AuthenticatedUser) {
    return this.websitesService.bulkImport(body.urls, user.id, body.scrapeFrequencyMinutes);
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

  @Patch(':id/brand-kit')
  @ApiOperation({ summary: 'Update isolated per-site brand kit & layout preset' })
  async updateBrandKit(
    @Param('id') id: string,
    @Body() body: UpdateBrandKitDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.websitesService.updateBrandKit(id, body, user.id);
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
  @ApiOperation({ summary: 'Synchronize RSS/WordPress feed articles for website' })
  async sync(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.websitesService.syncWebsite(id, user.id);
  }

  @Post(':id/import-url')
  @ApiOperation({ summary: 'Import individual article URL with SSRF protection' })
  async importUrl(
    @Param('id') id: string,
    @Body() body: ImportArticleUrlDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.websitesService.importUrl(id, body.url, user.id);
  }

  @Get(':id/wordpress-connector')
  @ApiOperation({ summary: 'Get optional WordPress Connector status (disabled by default)' })
  async getWordPressConnector(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.wpConnectorService.getStatus(id, user.id);
  }

  @Patch(':id/wordpress-connector')
  @ApiOperation({ summary: 'Configure optional WordPress Connector and preferred publishing method' })
  async configureWordPressConnector(
    @Param('id') id: string,
    @Body() body: ConfigureWordPressConnectorDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.wpConnectorService.configure(id, user.id, body);
  }

  @Post(':id/wordpress-connector/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Test optional WordPress Connector health endpoint (SSRF-safe)' })
  async testWordPressConnector(
    @Param('id') id: string,
    @Headers('x-pinpilot-token') token: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.wpConnectorService.testConnection(id, user.id, token);
  }

  @Post(':id/wordpress-connector/test-upload')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Upload a tiny valid PNG to WordPress Media Library to verify permanent HTTPS hosting' })
  async testWordPressConnectorUpload(
    @Param('id') id: string,
    @Headers('x-pinpilot-token') token: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.wpConnectorService.testImageUpload(id, user.id, token);
  }

  @Post(':id/wordpress-connector/push')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Push approved creatives to optional WordPress Connector with cross-method dedup (dry-run by default)' })
  async pushWordPressConnector(
    @Param('id') id: string,
    @Body() body: PushWordPressConnectorDto,
    @Headers('x-pinpilot-token') token: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.wpConnectorService.pushCreatives(id, user.id, body, token);
  }
}
