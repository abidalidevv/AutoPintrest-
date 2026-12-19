import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { NichesService } from '../services/niches.service.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { CreateNicheDto, UpdateNicheDto, AutoFillNicheDto } from '../dto/niche.dto.js';

@ApiTags('Niches')
@Controller('niches')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class NichesController {
  constructor(private readonly nichesService: NichesService) {}

  @Get()
  @ApiOperation({ summary: 'List all niches owned by authenticated user' })
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    const niches = await this.nichesService.findByUser(user.id);
    return { data: niches, total: niches.length };
  }

  @Post()
  @ApiOperation({ summary: 'Create a new niche' })
  async create(
    @Body() body: CreateNicheDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.nichesService.create(body, user.id);
  }

  @Post('auto-fill')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Auto-fill niche fields from a connected website or hint using AI/offline analyzer' })
  async autoFill(
    @Body() body: AutoFillNicheDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.nichesService.autoFill(user.id, body?.websiteId, body?.topicHint);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get niche by ID' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.nichesService.findById(id, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update niche settings' })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateNicheDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.nichesService.update(id, body, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete niche' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.nichesService.delete(id, user.id);
  }
}
