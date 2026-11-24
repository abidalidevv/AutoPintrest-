export type StockPhotoSource = 'pexels' | 'unsplash' | 'pixabay' | 'curated';

export interface StockPhoto {
  id: string;
  url: string;
  portraitUrl: string;
  photographer: string;
  photographerUrl?: string;
  source: StockPhotoSource;
  width: number;
  height: number;
  alt?: string;
}

export interface StockSearchOptions {
  query: string;
  perPage?: number;
  page?: number;
  apiKey?: string;
}

export interface StockProvider {
  readonly name: StockPhotoSource;
  readonly isConfigured: boolean;
  search(options: StockSearchOptions): Promise<StockPhoto[]>;
}
