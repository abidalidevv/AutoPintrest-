import { Controller, Get, Post, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { ArticlesService } from '../services/articles.service.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';

@ApiTags('Articles')
@Controller('articles')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class ArticlesController {
  constructor(private readonly articlesService: ArticlesService) {}

  @Get()
  @ApiOperation({ summary: 'List articles with filters (scoped to authenticated user)' })
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('websiteId') websiteId?: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
    @Query('search') search?: string,
  ) {
    return this.articlesService.findByUser(user.id, websiteId, limit, offset, search);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get article details by ID (with ownership check)' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.articlesService.findById(id, user.id);
  }

  @Post(':id/analyze')
  @ApiOperation({ summary: 'Run AI article semantic analysis and persist Pin concepts' })
  async analyze(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.articlesService.analyzeArticle(id, user.id);
  }
}
