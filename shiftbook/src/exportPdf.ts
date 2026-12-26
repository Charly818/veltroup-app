import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { T } from './i18n';
import { dayKey, Rate, Settings, Shift } from './model';
import { monthReport } from './report';

/** Makes the monthly report (A4) and opens the share sheet. */
export async function exportMonthPdf(shifts: Shift[], rates: Rate[], st: Settings, t: T, month: number) {
  const { uri } = await Print.printToFileAsync({ html: monthReport(shifts, rates, st, t, month), width: 595, height: 842, textZoom: 100 });
  const name = `shiftbook-${dayKey(month).slice(0, 7)}.pdf`;
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  await new File(uri).move(f);
  await Sharing.shareAsync(new File(Paths.cache, name).uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
}
