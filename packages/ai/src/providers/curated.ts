import { BaseStockAdapter } from './base-stock-adapter.js';
import { StockPhoto, StockSearchOptions } from './stock-photo.types.js';

export const CURATED_PORTRAIT_PHOTOS: Record<string, string[]> = {
  food: [
    'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  garden: [
    'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1463936575829-25148e1db1b8?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1459411552884-841db9b3cc2a?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1591857177580-dc82b9ac4e1e?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  decor: [
    'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  fitness: [
    'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  fashion: [
    'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  finance: [
    'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
  general: [
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1000&h=1500&q=85',
    'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1000&h=1500&q=85',
  ],
};

export class CuratedStockAdapter extends BaseStockAdapter {
  readonly name = 'curated' as const;
  readonly displayName = 'Curated Offline Fallback';
  readonly defaultLicense = 'PublicDomain' as const;
  readonly attributionRequired = false;
  readonly rateLimitPerHour = 100000;

  get isConfigured(): boolean {
    return true;
  }

  async executeSearch(options: StockSearchOptions): Promise<StockPhoto[]> {
    const q = options.query.toLowerCase().trim();
    let category = 'general';

    if (
      q.includes('garden') ||
      q.includes('plant') ||
      q.includes('leaf') ||
      q.includes('leaves') ||
      q.includes('flower') ||
      q.includes('herb') ||
      q.includes('succulent') ||
      q.includes('soil') ||
      q.includes('balcony') ||
      q.includes('pot') ||
      q.includes('mildew') ||
      q.includes('aphid') ||
      q.includes('pest') ||
      q.includes('compost') ||
      q.includes('prune') ||
      q.includes('mulch') ||
      q.includes('seed') ||
      q.includes('botan') ||
      q.includes('tree')
    ) {
      category = 'garden';
    } else if (
      q.includes('fit') ||
      q.includes('workout') ||
      q.includes('gym') ||
      q.includes('yoga') ||
      q.includes('exercise') ||
      q.includes('health')
    ) {
      category = 'fitness';
    } else if (
      q.includes('food') ||
      q.includes('recipe') ||
      q.includes('cook') ||
      q.includes('bread') ||
      q.includes('keto') ||
      q.includes('bake') ||
      q.includes('meal')
    ) {
      category = 'food';
    } else if (
      q.includes('decor') ||
      q.includes('interior') ||
      q.includes('furniture') ||
      q.includes('living room') ||
      q.includes('bedroom') ||
      q.includes('home design')
    ) {
      category = 'decor';
    } else if (
      q.includes('fashion') ||
      q.includes('style') ||
      q.includes('dress') ||
      q.includes('outfit')
    ) {
      category = 'fashion';
    } else if (
      q.includes('money') ||
      q.includes('finance') ||
      q.includes('save') ||
      q.includes('invest') ||
      q.includes('business')
    ) {
      category = 'finance';
    }

    const pool = CURATED_PORTRAIT_PHOTOS[category] || CURATED_PORTRAIT_PHOTOS.general;
    const count = options.perPage || 10;
    const selected = pool.slice(0, count);

    const altLabels: Record<string, string> = {
      garden: 'garden botanical plants herbs foliage soil pot',
      food: 'food culinary recipe baking kitchen meal',
      decor: 'interior home decor room styling furniture',
      fitness: 'fitness workout wellness exercise health',
      fashion: 'fashion style apparel wardrobe outfit',
      finance: 'finance savings planning notebook chart',
      general: 'editorial lifestyle natural light photograph',
    };

    return selected.map((url, idx) => ({
      id: `curated-${category}-${idx}`,
      url,
      portraitUrl: url,
      photographer: 'Royalty-Free Open Creative',
      photographerUrl: 'https://unsplash.com',
      source: 'curated',
      width: 1000,
      height: 1500,
      alt: `${altLabels[category] || category} visual photography`,
      license: 'PublicDomain',
      attributionRequired: false,
    }));
  }
}
