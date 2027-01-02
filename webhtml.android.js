import HTML from './html';
import COACH from './coach';

// The web UI was written for iPhone + Apple Health. On Android the same screens
// read Health Connect instead, so swap the wording, point the "Open Health"
// button at Health Connect and hide the App Store tip page.
const SWAPS = [
  ['Відкрий «Здоров’я» → профіль → Програми → VeltroUp і увімкни всі пункти.', 'Натисни «Відкрити Health Connect» і дозволь VeltroUp читати всі дані.'],
  ['Витрачену енергію рахує Apple Watch або iPhone. Спожите потрапляє в «Здоров’я» з додатку для підрахунку їжі.',
    'Витрачену енергію пишуть Google Fit, Samsung Health, Fitbit або годинник. Спожите потрапляє з додатку для підрахунку їжі, підключеного до Health Connect.'],
  ['Open Health → your profile → Apps → VeltroUp and turn on all categories.', 'Tap “Open Health Connect” and allow VeltroUp to read all data.'],
  ['Energy burned comes from Apple Watch or iPhone. Food comes from any food-tracking app that writes to Health.',
    'Energy burned comes from Google Fit, Samsung Health, Fitbit or your watch. Food comes from any food-tracking app connected to Health Connect.'],
  ['«Здоров’я»', 'Health Connect'],
  ['Здоров’ї', 'Health Connect'],
  ['No Health data yet', 'No Health Connect data yet'],
  ['reads data from Health and', 'reads data from Health Connect and'],
  ["b:'Open Health'", "b:'Open Health Connect'"],
  ['when Health has no', 'when Health Connect has no'],
  ['average from Health', 'average from Health Connect'],
  ['з Health:', 'з Health Connect:'],
  ['your Health average', 'your Health Connect average'],
  ['x-apple-health://', 'hc:open'],
  ['Синхронізувати з Фітнесом', 'Синхронізувати з Health Connect'],
  ['скільки Фітнес на цю мить', 'скільки Health Connect на цю мить'],
  ['Sync with Fitness', 'Sync with Health Connect'],
  ['the same as Fitness right now', 'the same as Health Connect right now'],
  ['Synchronizuj z Fitness', 'Synchronizuj z Health Connect'],
  ['tyle samo co Fitness', 'tyle samo co Health Connect'],
  ['gdy Zdrowie nie ma', 'gdy Health Connect nie ma'],
  ['Mit Fitness synchronisieren', 'Mit Health Connect synchronisieren'],
  ['dasselbe wie Fitness', 'dasselbe wie Health Connect'],
  ['wenn Health für', 'wenn Health Connect für'],
  ['Sincronizza con Fitness', 'Sincronizza con Health Connect'],
  ['valore di Fitness', 'valore di Health Connect'],
  ['se Salute non ha', 'se Health Connect non ha'],
  ['Synchroniser avec Forme', 'Synchroniser avec Health Connect'],
  ['valeur que Forme', 'valeur que Health Connect'],
  ["si Santé n'a", "si Health Connect n'a"],
  ['Sincronizar con Fitness', 'Sincronizar con Health Connect'],
  ['mismo que Fitness', 'mismo que Health Connect'],
  ['si Salud no', 'si Health Connect no'],
  ['Sincronizar com Fitness', 'Sincronizar com Health Connect'],
  ['mesmo que o Fitness', 'mesmo que o Health Connect'],
  ['se a Saúde não', 'se o Health Connect não'],
  ['на твоєму iPhone', 'на твоєму телефоні'],
  ['on your iPhone', 'on your phone'],
];
// The tip page sells App Store purchases and promises "no ads", so Android has no way into it.
const HIDE_TIPS = '<style>#toFund{display:none!important}</style>';

// Tells the app about natural pauses, where a full-screen ad may appear: a weight or a gym record
// was really saved, or the day card was closed. Nothing is reported while the user is filling something in.
const PAUSES = `<script>
document.addEventListener('click',function(e){
  var id=e.target&&e.target.id,say=function(){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('pause')};
  if(id==='dayBack'){say();return}
  if(id!=='wBtn'&&id!=='rSave')return;
  var was=JSON.stringify([S.wt,S.rec]);
  setTimeout(function(){if(JSON.stringify([S.wt,S.rec])!==was)say()},0);
},true);
</script>`;

let html = HTML.replace('</body>', () => COACH + '</body>');
for (const [a, b] of SWAPS) html = html.split(a).join(b);
export default html.replace('</head>', () => HIDE_TIPS + PAUSES + '</head>');
