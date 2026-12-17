import HTML from './html';

// The web UI was written for iPhone + Apple Health. On Android the same screens
// read Health Connect instead, so swap the wording, point the "Open Health"
// button at Health Connect and hide the App Store tip buttons.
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
  ['на твоєму iPhone', 'на твоєму телефоні'],
  ['on your iPhone', 'on your phone'],
];
const HIDE_TIPS = '<script>document.addEventListener("DOMContentLoaded",function(){var b=document.querySelector(".tipb");if(b&&b.parentNode)b.parentNode.style.display="none"});</script>';

let html = HTML;
for (const [a, b] of SWAPS) html = html.split(a).join(b);
export default html.replace('</head>', HIDE_TIPS + '</head>');
