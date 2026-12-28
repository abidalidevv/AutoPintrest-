export interface ExportPinItem {
  title: string;
  description: string;
  destinationUrl: string;
  boardName: string;
  imageUrl: string;
  altText?: string | null;
  scheduledFor: string;
}

export const CSV_HEADERS = ['Title','Media URL','Pinterest board','Thumbnail','Description','Link','Publish date','Keywords'];

export interface ExportPackResult {
  csvContent: string;
  jsonManifest: string;
  totalItems: number;
  headers: string[];
  rows: string[][];
}

export function escapeCsvField(field: string): string {
  return /[,"\r\n]/.test(field) ? '"' + field.replace(/"/g, '""') + '"' : field;
}

export function validateField(value: string, max: number) {
  if (typeof value !== 'string' || Array.from(value).length > max ||
      /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF\p{Cs}]/u.test(value) ||
      /^[\s\u200B]*[=+@-]/u.test(value) || /^[\t\r\n]/.test(value)) {
    throw new Error('Review text length, encoding and spreadsheet formula prefixes.');
  }
  return value;
}

export function generateExportPack(pins: ExportPinItem[]): ExportPackResult {
  if (!pins.length || pins.length > 200) throw new Error('Select between 1 and 200 Pins.');
  const rows = pins.map(pin => {
    if (!pin.title.trim() || !pin.boardName.trim()) throw new Error('Title and board are required.');
    for (const raw of [pin.imageUrl,pin.destinationUrl]) {
      const u = new URL(raw);
      if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.') ||
          !raw.startsWith('https://') || /[\r\n\t]/.test(raw)) throw new Error('A direct HTTPS URL is required.');
    }
    if (!/(Z|[+-]\d{2}:\d{2})$/.test(pin.scheduledFor)) throw new Error('Specify a time zone.');
    return [validateField(pin.title,100),pin.imageUrl,validateField(pin.boardName,100),'',
      validateField(pin.description,500),pin.destinationUrl,new Date(pin.scheduledFor).toISOString().slice(0,19),''];
  });
  const csvContent = [CSV_HEADERS,...rows].map(row=>row.map(escapeCsvField).join(',')).join('\r\n') + '\r\n';
  return { csvContent, headers: CSV_HEADERS, rows, totalItems: rows.length,
    jsonManifest: JSON.stringify({ generator: 'PinPilot AI Export Pack', totalPins: pins.length, pins }) };
}
