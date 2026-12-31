import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

// Opens the system share sheet with the weekly card. The page draws the PNG and sends it as base64.
export async function shareCard(base64) {
  const file = new File(Paths.cache, 'veltroup-week.png');
  file.create({ overwrite: true });
  await file.write(base64, { encoding: 'base64' });
  await shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
}
