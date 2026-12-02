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
}
