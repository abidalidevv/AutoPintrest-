import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { CampaignsService } from '../services/campaigns.service.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../common/current-user.decorator.js';
import { IngestPolicyDto, CreateCampaignDto, UpdateCampaignDto, GenerateBatchDto } from '../dto/campaign.dto.js';

@ApiTags('Campaigns')
@Controller('campaigns')
@UseGuards(AuthGuard)
@ApiCookieAuth()
@ApiBearerAuth()
export class CampaignsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Get()
  @ApiOperation({ summary: 'List all campaigns owned by authenticated user' })
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    const campaigns = await this.campaignsService.findByUser(user.id);
    return { data: campaigns, total: campaigns.length };
  }

  @Post()
  @ApiOperation({ summary: 'Create a new campaign' })
  async create(
    @Body() body: CreateCampaignDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.create(body, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get campaign details by ID' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.findById(id, user.id);
  }

  @Post(':id/estimate-backfill')
  estimate(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser, @Body() body: IngestPolicyDto) {
    return this.campaignsService.estimateBackfill(id, user.id, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update campaign settings' })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateCampaignDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.update(id, body, user.id);
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause campaign publishing schedule' })
  async pause(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.setActive(id, user.id, false);
  }

  @Post(':id/resume')
  @ApiOperation({ summary: 'Resume campaign publishing schedule' })
  async resume(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.setActive(id, user.id, true);
  }

  @Post(':id/generate')
  @ApiOperation({ summary: 'Asynchronously enqueue bulk AI creative generation for campaign' })
  async generate(
    @Param('id') id: string,
    @Body() body: GenerateBatchDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.generateBatch(id, body, user.id);
  }

  @Get(':id/batches')
  @ApiOperation({ summary: 'List all generation batches for a campaign' })
  async listBatches(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.listBatches(id, user.id);
  }

  @Get(':id/batches/:batchId')
  @ApiOperation({ summary: 'Get status and telemetry of a specific generation batch' })
  async getBatch(
    @Param('id') id: string,
    @Param('batchId') batchId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.getBatch(id, batchId, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete campaign' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.delete(id, user.id);
  }
}
