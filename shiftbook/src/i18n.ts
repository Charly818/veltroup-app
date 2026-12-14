import { getLocales } from 'expo-localization';

const uk = {
  tabToday: 'Сьогодні', tabJournal: 'Журнал', tabRates: 'Ставки', tabSettings: 'Налаштування',
  start: 'Почати зміну', pause: 'Перерва', resume: 'Продовжити', finish: 'Завершити',
  onShift: 'На зміні', onBreak: 'Перерва', notWorking: 'Ви не на зміні',
  startedAt: 'Початок', breakTotal: 'Перерви', earnedNow: 'Зароблено',
  today: 'Сьогодні', week: 'Тиждень', month: 'Місяць', year: 'Рік',
  hoursShort: 'год', minShort: 'хв', perHour: '/год',
  recent: 'Останні зміни', noShifts: 'Ще немає змін', noShiftsHint: 'Почніть таймер або додайте зміну вручну.',
  addShift: 'Додати зміну', editShift: 'Редагувати зміну', newShift: 'Нова зміна',
  date: 'Дата', from: 'Початок', to: 'Кінець', breakMin: 'Перерва, хв', rate: 'Ставка', note: 'Нотатка', extra: 'Бонус / чайові',
  save: 'Зберегти', cancel: 'Скасувати', delete: 'Видалити', close: 'Закрити', done: 'Готово',
  deleteShiftQ: 'Видалити цю зміну?', deleteRateQ: 'Видалити ставку? Зміни з нею залишаться, але без оплати.',
  endBeforeStart: 'Кінець має бути пізніше за початок',
  worked: 'Відпрацьовано', earned: 'Заробіток', shifts: 'Змін', overtime: 'Понаднормові', avgPerHour: 'Середня ставка',
  rates: 'Ставки', addRate: 'Додати ставку', newRate: 'Нова ставка', editRate: 'Ставка',
  rateName: 'Назва', rateAmount: 'Сума за годину', color: 'Колір',
  changeRate: 'Змінити ставку з дати', newAmount: 'Нова сума', effectiveFrom: 'Діє з', apply: 'Застосувати',
  history: 'Історія ставки', since: 'з', current: 'зараз',
  defaultRateName: 'Основна',
  rateHint: 'Коли ставка змінюється, старі зміни рахуються за старою сумою.',
  welcomeTitle: 'Вітаємо у Shiftbook', welcomeText: 'Вкажіть вашу погодинну ставку. Пізніше можна додати інші ставки або змінити цю.',
  currency: 'Валюта', getStarted: 'Почати',
  settings: 'Налаштування', language: 'Мова', langAuto: 'Як у системі',
  otTitle: 'Понаднормові', otEnabled: 'Рахувати понаднормові', otAfter: 'Після годин за день', otMult: 'Множник',
  weekendTitle: 'Вихідні', weekendEnabled: 'Надбавка за суботу й неділю', weekendMult: 'Множник',
  timerTitle: 'Таймер зміни', timerEnabled: 'Показувати таймер', timerHint: 'Кнопки «Почати / Завершити» на головному екрані', quickAdd: 'Додати зміну за сьогодні',
  rounding: 'Округлення часу', roundNone: 'Без', goal: 'Ціль на місяць', goalHint: '0 = вимкнено',
  goalOf: 'з цілі',
  exportCsv: 'Експорт у CSV', exportAll: 'Експортувати всі зміни', exportPeriod: 'Експорт CSV',
  data: 'Дані', clearAll: 'Видалити всі дані', clearAllQ: 'Видалити всі зміни і ставки? Це не можна скасувати.',
  about: 'Дані зберігаються лише на цьому iPhone.',
  weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'],
  months: ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'],
  monthsGen: ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'],
  allDays: 'Усі дні', dayTotal: 'За день', noRate: 'Без ставки',
  csvHeader: 'Дата;Початок;Кінець;Перерва (хв);Години;Понаднормові (год);Ставка;Сума за год;Бонус;Заробіток;Нотатка',
  timerRate: 'Ставка для зміни', yes: 'Так', no: 'Ні',
};

type Dict = typeof uk;

const en: Dict = {
  tabToday: 'Today', tabJournal: 'Log', tabRates: 'Rates', tabSettings: 'Settings',
  start: 'Start shift', pause: 'Break', resume: 'Resume', finish: 'Finish',
  onShift: 'On shift', onBreak: 'On break', notWorking: 'You are off the clock',
  startedAt: 'Started', breakTotal: 'Breaks', earnedNow: 'Earned',
  today: 'Today', week: 'Week', month: 'Month', year: 'Year',
  hoursShort: 'h', minShort: 'm', perHour: '/h',
  recent: 'Recent shifts', noShifts: 'No shifts yet', noShiftsHint: 'Start the timer or add a shift manually.',
  addShift: 'Add shift', editShift: 'Edit shift', newShift: 'New shift',
  date: 'Date', from: 'Start', to: 'End', breakMin: 'Break, min', rate: 'Rate', note: 'Note', extra: 'Bonus / tips',
  save: 'Save', cancel: 'Cancel', delete: 'Delete', close: 'Close', done: 'Done',
  deleteShiftQ: 'Delete this shift?', deleteRateQ: 'Delete this rate? Shifts using it stay, but unpaid.',
  endBeforeStart: 'End must be after start',
  worked: 'Worked', earned: 'Earnings', shifts: 'Shifts', overtime: 'Overtime', avgPerHour: 'Average rate',
  rates: 'Rates', addRate: 'Add rate', newRate: 'New rate', editRate: 'Rate',
  rateName: 'Name', rateAmount: 'Amount per hour', color: 'Color',
  changeRate: 'Change rate from a date', newAmount: 'New amount', effectiveFrom: 'Effective from', apply: 'Apply',
  history: 'Rate history', since: 'from', current: 'now',
  defaultRateName: 'Main',
  rateHint: 'When a rate changes, older shifts keep the old amount.',
  welcomeTitle: 'Welcome to Shiftbook', welcomeText: 'Enter your hourly rate. You can add more rates or change it later.',
  currency: 'Currency', getStarted: 'Get started',
  settings: 'Settings', language: 'Language', langAuto: 'System',
  otTitle: 'Overtime', otEnabled: 'Count overtime', otAfter: 'After hours per day', otMult: 'Multiplier',
  weekendTitle: 'Weekends', weekendEnabled: 'Saturday & Sunday premium', weekendMult: 'Multiplier',
  timerTitle: 'Shift timer', timerEnabled: 'Show timer', timerHint: 'Start / Finish buttons on the main screen', quickAdd: 'Add today\'s shift',
  rounding: 'Time rounding', roundNone: 'None', goal: 'Monthly goal', goalHint: '0 = off',
  goalOf: 'of goal',
  exportCsv: 'Export CSV', exportAll: 'Export all shifts', exportPeriod: 'Export CSV',
  data: 'Data', clearAll: 'Delete all data', clearAllQ: 'Delete all shifts and rates? This cannot be undone.',
  about: 'Your data stays on this iPhone only.',
  weekdays: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  monthsGen: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  allDays: 'All days', dayTotal: 'Day total', noRate: 'No rate',
  csvHeader: 'Date,Start,End,Break (min),Hours,Overtime (h),Rate,Per hour,Bonus,Earnings,Note',
  timerRate: 'Rate for this shift', yes: 'Yes', no: 'No',
};

export type Lang = 'uk' | 'en';
export const systemLang = (): Lang => {
  const c = getLocales()[0]?.languageCode;
  return c === 'uk' || c === 'ru' ? 'uk' : 'en';
};
export const dicts: Record<Lang, Dict> = { uk, en };
export type T = Dict;
