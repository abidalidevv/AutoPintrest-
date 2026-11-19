import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { WebsiteDto, DEMO_WEBSITES, DEMO_USER } from '@pinpilot/shared';

@Injectable()
export class WebsitesService {
  private websites: Array<WebsiteDto & { userId: string }> = DEMO_WEBSITES.map((w) => ({
    ...w,
    userId: DEMO_USER.id,
  }));

  async findByUser(userId: string): Promise<WebsiteDto[]> {
    return this.websites.filter((w) => w.userId === userId);
  }

  async findById(id: string, userId: string): Promise<WebsiteDto> {
    const site = this.websites.find((w) => w.id === id);
    if (!site) {
      throw new NotFoundException(`Website with ID '${id}' not found.`);
    }
    if (site.userId !== userId) {
      throw new ForbiddenException('Access denied: You do not own this website resource.');
    }
    return site;
  }

  async create(data: Partial<WebsiteDto>, userId: string): Promise<WebsiteDto> {
    if (!data.domain) {
      throw new BadRequestException('Website domain is required.');
    }

    const domainExists = this.websites.some(
      (w) => w.domain.toLowerCase() === data.domain!.toLowerCase(),
    );
    if (domainExists) {
      throw new BadRequestException(`Website domain '${data.domain}' is already registered.`);
    }

    const newWebsite: WebsiteDto & { userId: string } = {
      id: `web_${Date.now()}`,
      userId,
      name: data.name || data.domain,
      domain: data.domain,
      baseUrl: data.baseUrl || `https://${data.domain}`,
      platform: data.platform || (('WORDPRESS' as any)),
      rssUrl: data.rssUrl,
      sitemapUrl: data.sitemapUrl,
      wpRestUrl: data.wpRestUrl,
      defaultLanguage: data.defaultLanguage || 'en',
      targetCountry: data.targetCountry || 'US',
      timezone: data.timezone || 'UTC',
      importFrequencyMin: data.importFrequencyMin || 60,
      isActive: true,
      articlesCount: 0,
      lastSyncAt: null,
      lastSyncError: null,
    };

    this.websites.unshift(newWebsite);
    return newWebsite;
  }

  async update(id: string, data: Partial<WebsiteDto>, userId: string): Promise<WebsiteDto> {
    const site = await this.findById(id, userId);
    Object.assign(site, data);
    return site;
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.findById(id, userId); // Verifies ownership
    this.websites = this.websites.filter((w) => w.id !== id);
  }
}
