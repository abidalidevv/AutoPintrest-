export interface ExportPinItem {
  title: string;
  description: string;
  destinationUrl: string;
  boardName: string;
  imageUrl: string;
  altText?: string | null;
  scheduledFor: string;
}

export interface ExportPackResult {
  csvContent: string;
  jsonManifest: string;
  totalItems: number;
}

export function escapeCsvField(field: string): string {
  if (field.includes(',') || field.includes('"') || field.includes('\n')) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

export function generateExportPack(pins: ExportPinItem[]): ExportPackResult {
  const headers = ['Title', 'Media URL', 'Destination URL', 'Board Name', 'Description', 'Alt Text', 'Publish Time'];
  const rows: string[] = [headers.join(',')];

  for (const pin of pins) {
    // Pinterest character limit constraints
    const cleanTitle = pin.title.slice(0, 100);
    const cleanDesc = pin.description.slice(0, 500);

    const row = [
      escapeCsvField(cleanTitle),
      escapeCsvField(pin.imageUrl),
      escapeCsvField(pin.destinationUrl),
      escapeCsvField(pin.boardName),
      escapeCsvField(cleanDesc),
      escapeCsvField(pin.altText || ''),
      escapeCsvField(pin.scheduledFor),
    ];
    rows.push(row.join(','));
  }

  const csvContent = rows.join('\r\n');
  const jsonManifest = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      generator: 'PinPilot AI Export Pack Utility v2.0',
      totalPins: pins.length,
      pins,
    },
    null,
    2,
  );

  return {
    csvContent,
    jsonManifest,
    totalItems: pins.length,
  };
}
