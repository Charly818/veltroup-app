// Features on top of the base screens in html.js: own targets for training and rest days, energy use
// worked out from weight and food, protein after a record, a warning when weight and strength fall
// together, typing food in by hand, sample data for an empty phone, and the weekly share card.
// Appended to the page by webhtml.js / webhtml.android.js. No backticks or template placeholders inside.
export default String.raw`
<style>
.btn.alt{background:var(--line);color:var(--ink)}
.onb .onbb{margin-top:14px}.onb details{margin-top:14px;border-top:1px solid var(--line);padding-top:12px}.onb summary{color:var(--mute);font-size:14px;font-weight:600;cursor:pointer}
.card.smp{background:none;border:1.5px dashed #FFD166;padding:14px}.smp b{color:#FFD166}:root[data-theme=light] .smp b{color:#946200}.smp .hint{margin:4px 0 10px}.smp .btn{padding:11px}
.card.warn{border:1.5px solid var(--sur)}.warn h3{margin:0 0 6px;font-size:17px;color:var(--sur)}.warn p{margin:0 0 8px;font-size:15px}
.lnk{font:inherit;font-size:13px;font-weight:600;color:var(--mute);background:none;border:0;padding:8px 0 0;cursor:pointer}
.plan .seg,.sheet .seg{background:var(--bg);border-radius:14px;padding:3px;margin:0 0 14px}
.plan .seg button,.sheet .seg button{background:none;border:0;padding:9px 4px;border-radius:11px}
.plan .seg button.sel,.sheet .seg button.sel{background:var(--card);color:var(--acc)}
.plan .phd{display:flex;align-items:flex-end;justify-content:space-between;gap:10px}
.plan .phd>b{font-size:44px;line-height:1;font-weight:800}.plan .phd small{font-size:15px;color:var(--mute);font-weight:600;margin-left:4px}
.plan .phd>div{text-align:right;font-size:13px;color:var(--mute);line-height:1.25}.plan .phd>div b{display:block;font-size:20px;color:var(--ink)}
.pbar{height:10px;border-radius:5px;background:var(--line);overflow:hidden;margin:12px 0 4px}.pbar i{display:block;height:100%;border-radius:5px;background:var(--acc)}.pbar i.ov{background:var(--sur)}.pbar i.pr{background:#FF6B8B}
.plab{display:flex;justify-content:space-between;font-size:13px;color:var(--mute)}
.logc .lday{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;font-weight:700}.logc .lday button{font:inherit;font-size:20px;width:44px;height:40px;border:0;border-radius:12px;background:var(--bg);color:var(--ink);cursor:pointer}.logc .lday button:disabled{opacity:.3}
.logc .lf{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.logc .lf input{margin:0;min-width:0}.logc .lf .btn,.logc .lf .w2{grid-column:1/-1}.logc .lf .btn{padding:12px}
.logc .li{display:flex;align-items:center;gap:10px;padding:6px 2px;border-top:1px solid var(--line);font-size:15px}.logc .li b{flex:1}.logc .li button{font:inherit;font-size:18px;color:var(--mute);background:none;border:0;width:40px;height:36px;cursor:pointer}
.logc .lopen{width:100%;font:inherit;font-weight:700;font-size:15px;color:var(--acc);background:var(--bg);border:0;border-radius:14px;padding:12px;cursor:pointer}
.tde .bal{margin-top:0}.tde ul{list-style:none;margin:12px 0 0;padding:0}.tde li{display:flex;justify-content:space-between;padding:7px 0;border-top:1px solid var(--line);font-size:15px;color:var(--mute)}.tde li b{color:var(--ink)}.tde li.ok b{color:var(--def)}
.rec .rprot{margin-top:10px;padding:12px 14px;border-radius:14px;background:var(--bg);font-size:15px}.rec .rprot b{display:block;color:#FF6B8B}.rec .rprot span{color:var(--mute);font-size:13px}
.shb{width:100%;font:inherit;font-weight:700;font-size:15px;color:var(--acc);background:var(--bg);border:0;border-radius:14px;padding:12px;margin-top:14px;cursor:pointer}
.sheet{position:fixed;inset:0;z-index:20;background:var(--bg);display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 12px) 20px calc(env(safe-area-inset-bottom,0px) + 14px);animation:fade .2s both}
.sheet .shx{align-self:flex-end;font:inherit;font-size:22px;width:44px;height:40px;border:0;border-radius:12px;background:var(--card);color:var(--ink);cursor:pointer;margin-bottom:8px}
.sheet .shp{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;margin-bottom:12px}.sheet canvas{max-width:100%;max-height:100%;border-radius:20px;box-shadow:0 14px 40px rgba(0,0,0,.45)}
.sheet .seg{background:var(--card)}.sheet .seg button.sel{background:var(--bg)}
.sheet .sho{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}.sheet .sw{margin:0;gap:8px}.sheet .sw button{width:32px;height:32px}
.sheet .sho label{margin:0;display:flex;align-items:center;gap:8px;font-size:14px}.sheet .sho input{width:22px;height:22px;margin:0;accent-color:var(--acc)}
nav{overflow:visible;align-items:center;gap:2px}
nav button{padding:7px 2px 6px;font-size:11px;line-height:1.2;min-width:0}nav button span{display:block;margin-top:3px;white-space:nowrap}
nav #nAdd{flex:none;width:58px;height:58px;margin:-22px 4px 0;padding:0;border-radius:50%!important;background:var(--acc)!important;color:#000;box-shadow:0 8px 22px color-mix(in srgb,var(--acc) 40%,transparent)}
nav #nAdd svg{transition:transform .25s}nav #nAdd[aria-expanded=true] svg{transform:rotate(45deg)}
main{padding-bottom:128px}.daysheet{bottom:104px}
#addBack{position:fixed;inset:0;z-index:3;background:rgba(0,0,0,.45);animation:fade .2s both}
.addm{position:absolute;left:50%;bottom:calc(112px - env(safe-area-inset-bottom,0px));width:min(300px,calc(100% - 40px));margin-left:calc(min(300px,100% - 40px)/-2);z-index:4;background:var(--card);border-radius:22px;padding:8px;box-shadow:0 16px 40px rgba(0,0,0,.5);animation:rise .25s cubic-bezier(.2,.9,.3,1) both}
.addm button{display:flex;align-items:center;gap:14px;width:100%;font:inherit;font-weight:700;color:var(--ink);background:none;border:0;border-radius:16px;padding:14px;text-align:left;cursor:pointer}.addm button:active{background:var(--bg)}.addm svg{color:var(--acc);flex:none}
</style>
<script>
(function(){
var T={
uk:{nD:'Сьогодні',nG:'Зал',nP:'Прогрес',nS:'Ще',nA:'Записати',aF:'Їжа',aW:'Вага',aR:'Результат у залі',plan:'Ціль на сьогодні',log:'Записати вручну',tdee:'Реальні витрати',
stT:'Почни за хвилину',stP:'Запиши, що ти сьогодні з’їв, або подивись застосунок на прикладі. Підключати нічого не треба.',stM:'Записати самому',stS:'Показати приклад',stH:'Підключити дані про здоров’я',
smT:'Приклад даних',smP:'Це вигадані цифри, щоб показати можливості. Твої власні дані не змінюються.',smX:'Закрити приклад',
dT:'Тренування',dR:'Відпочинок',kc:'ккал',left:'залишилось',over:'понад ціль',plTR:'Тренування %1 · відпочинок %2 ккал.',plSame:'За тиждень у середньому виходить %.',plAuto:'Записане тренування або рекорд перемикає день автоматично.',
sReal:'Основа: твої реальні витрати, % ккал.',sAvg:'Основа: середні витрати за 2 тижні, % ккал.',sEst:'Основа: приблизна оцінка, % ккал. Стане точнішою, коли буде більше даних.',sMan:'Основа: ціль, яку ти задав, % ккал.',
plSet:'Налаштувати ціль',plBase:'Середня ціль на день, ккал (порожньо = авто)',plCyc:'Різниця між тренуванням і відпочинком, ккал',
lE:'Спожито, ккал',lP:'Білок, г',lA:'Спалено активністю, ккал',lAdd:'Додати',lOpen:'+ Додати їжу вручну',lH:'Записане тут додається до їжі з інших застосунків.',tod:'Сьогодні',yst:'Вчора',act:'активність',
tK:'ккал на день, ±%',tP:'Пораховано з твоєї ваги та їжі за % дн., а не з формули.',tMore:'Годинник і телефон показують на % ккал більше.',tLess:'Годинник і телефон показують на % ккал менше.',tSame:'Збігається з тим, що показують годинник і телефон.',
tNo:'Поки замало даних. Коли всі пункти закриються, тут буде твоя справжня витрата енергії.',tNoise:'Вага поки сильно стрибає, тому цифра була б неточною. Записуй вагу і їжу ще кілька днів.',tN1:'Днів між зважуваннями',tN2:'Зважувань',tN3:'Днів із записаною їжею',tW:'Рахуються останні 28 днів і дні від 800 ккал.',
wT:'Вага і сила падають разом',wW:'Вага: % кг за тиждень',wS:'сила: %',wP:'Можливо, ти худнеш зашвидко. Спробуй додати 200–300 ккал на день, їсти більше білка і краще відпочивати.',wX:'Зрозуміло, сховати на тиждень',
pMore:'Для відновлення з’їж сьогодні ще близько % г білка',pOf:'Уже є %1 з %2 г',pDone:'Білка на сьогодні вже досить',pNoW:'Запиши свою вагу, і тут буде, скільки білка з’їсти після рекорду.',pZero:'Білок за сьогодні ще не записаний. Ціль: % г',
shB:'Поділитися тижнем',shG:'Поділитися',shS:'Сторіс',shQ:'Квадрат',shW:'Показувати вагу',shF:'Не вдалося поділитися. Спробуй ще раз.',cT:'Мій тиждень',cE:'ккал на день у середньому',cW:'вага за тиждень',cR:'нові рекорди',cD:'тренувальні дні',cB:'Баланс по днях'},
en:{nD:'Today',nG:'Gym',nP:'Progress',nS:'More',nA:'Add',aF:'Food',aW:'Weight',aR:'Gym result',plan:'Target for today',log:'Add by hand',tdee:'Real energy use',
stT:'Start in a minute',stP:'Add what you ate today, or look around with sample data. Nothing needs to be connected.',stM:'Add my own',stS:'Show a sample',stH:'Connect health data',
smT:'Sample data',smP:'These numbers are made up to show what the app does. Your own data is not changed.',smX:'Close the sample',
dT:'Training',dR:'Rest',kc:'kcal',left:'left',over:'over target',plTR:'Training %1 · rest %2 kcal.',plSame:'Over a week it averages %.',plAuto:'A logged workout or a gym record switches the day automatically.',
sReal:'Based on your real energy use, % kcal.',sAvg:'Based on your 2-week average burn, % kcal.',sEst:'Based on a rough estimate, % kcal. It gets better with more data.',sMan:'Based on the target you set, % kcal.',
plSet:'Adjust target',plBase:'Average daily target, kcal (empty = auto)',plCyc:'Difference between training and rest, kcal',
lE:'Eaten, kcal',lP:'Protein, g',lA:'Burned by activity, kcal',lAdd:'Add',lOpen:'+ Add food by hand',lH:'Entries here are added to food from other apps.',tod:'Today',yst:'Yesterday',act:'activity',
tK:'kcal per day, ±%',tP:'Worked out from your weight and food over % days, not from a formula.',tMore:'Your watch and phone show % kcal more.',tLess:'Your watch and phone show % kcal less.',tSame:'This matches what your watch and phone show.',
tNo:'Not enough data yet. Once every line is complete, your true energy use appears here.',tNoise:'Your weight still jumps too much for an accurate number. Keep logging weight and food for a few more days.',tN1:'Days between weigh-ins',tN2:'Weigh-ins',tN3:'Days with food logged',tW:'Counts the last 28 days, and days from 800 kcal.',
wT:'Weight and strength are both falling',wW:'Weight: % kg per week',wS:'strength: %',wP:'You may be losing weight too fast. Try adding 200–300 kcal a day, eating more protein and resting more.',wX:'Got it, hide for a week',
pMore:'To recover, eat about % g more protein today',pOf:'%1 of %2 g so far',pDone:'You already have enough protein today',pNoW:'Log your weight to see how much protein to eat after a record.',pZero:'No protein logged today yet. Target: % g',
shB:'Share my week',shG:'Share',shS:'Story',shQ:'Square',shW:'Show weight',shF:'Could not share. Please try again.',cT:'My week',cE:'kcal a day on average',cW:'weight this week',cR:'new records',cD:'training days',cB:'Balance by day'},
pl:{nD:'Dziś',nG:'Siłownia',nP:'Postępy',nS:'Więcej',nA:'Dodaj',aF:'Jedzenie',aW:'Waga',aR:'Wynik z siłowni',plan:'Cel na dziś',log:'Dodaj ręcznie',tdee:'Rzeczywisty wydatek',
stT:'Zacznij w minutę',stP:'Zapisz, co dziś zjadłeś, albo obejrzyj aplikację na przykładowych danych. Nie trzeba niczego podłączać.',stM:'Wpiszę sam',stS:'Pokaż przykład',stH:'Połącz dane zdrowotne',
smT:'Przykładowe dane',smP:'Te liczby są zmyślone, żeby pokazać możliwości. Twoje dane się nie zmieniają.',smX:'Zamknij przykład',
dT:'Trening',dR:'Odpoczynek',kc:'kcal',left:'zostało',over:'ponad cel',plTR:'Trening %1 · odpoczynek %2 kcal.',plSame:'Średnio w tygodniu wychodzi %.',plAuto:'Zapisany trening lub rekord przełącza dzień automatycznie.',
sReal:'Podstawa: Twój rzeczywisty wydatek, % kcal.',sAvg:'Podstawa: średni wydatek z 2 tygodni, % kcal.',sEst:'Podstawa: przybliżony szacunek, % kcal. Będzie dokładniejszy z większą ilością danych.',sMan:'Podstawa: ustawiony przez Ciebie cel, % kcal.',
plSet:'Dostosuj cel',plBase:'Średni cel dzienny, kcal (puste = auto)',plCyc:'Różnica między treningiem a odpoczynkiem, kcal',
lE:'Spożyto, kcal',lP:'Białko, g',lA:'Spalono aktywnością, kcal',lAdd:'Dodaj',lOpen:'+ Dodaj jedzenie ręcznie',lH:'Wpisy stąd dodają się do jedzenia z innych aplikacji.',tod:'Dziś',yst:'Wczoraj',act:'aktywność',
tK:'kcal dziennie, ±%',tP:'Obliczone z Twojej wagi i jedzenia z % dni, a nie ze wzoru.',tMore:'Zegarek i telefon pokazują o % kcal więcej.',tLess:'Zegarek i telefon pokazują o % kcal mniej.',tSame:'Zgadza się z tym, co pokazują zegarek i telefon.',
tNo:'Za mało danych. Gdy wszystkie punkty będą gotowe, pojawi się tu Twój prawdziwy wydatek energii.',tNoise:'Waga jeszcze zbyt mocno skacze, by podać dokładną liczbę. Zapisuj wagę i jedzenie jeszcze kilka dni.',tN1:'Dni między ważeniami',tN2:'Ważenia',tN3:'Dni z zapisanym jedzeniem',tW:'Liczy się ostatnie 28 dni i dni od 800 kcal.',
wT:'Waga i siła spadają razem',wW:'Waga: % kg na tydzień',wS:'siła: %',wP:'Możliwe, że chudniesz za szybko. Spróbuj dodać 200–300 kcal dziennie, jeść więcej białka i lepiej odpoczywać.',wX:'Rozumiem, ukryj na tydzień',
pMore:'Dla regeneracji zjedz dziś jeszcze około % g białka',pOf:'Jest już %1 z %2 g',pDone:'Białka na dziś już wystarczy',pNoW:'Zapisz wagę, a zobaczysz, ile białka zjeść po rekordzie.',pZero:'Dziś nie zapisano jeszcze białka. Cel: % g',
shB:'Udostępnij tydzień',shG:'Udostępnij',shS:'Relacja',shQ:'Kwadrat',shW:'Pokaż wagę',shF:'Nie udało się udostępnić. Spróbuj ponownie.',cT:'Mój tydzień',cE:'kcal dziennie średnio',cW:'waga w tygodniu',cR:'nowe rekordy',cD:'dni treningowe',cB:'Bilans dzienny'},
de:{nD:'Heute',nG:'Gym',nP:'Verlauf',nS:'Mehr',nA:'Eintragen',aF:'Essen',aW:'Gewicht',aR:'Gym-Ergebnis',plan:'Ziel für heute',log:'Von Hand eintragen',tdee:'Echter Verbrauch',
stT:'In einer Minute starten',stP:'Trage ein, was du heute gegessen hast, oder sieh dir die App mit Beispieldaten an. Du musst nichts verbinden.',stM:'Selbst eintragen',stS:'Beispiel zeigen',stH:'Gesundheitsdaten verbinden',
smT:'Beispieldaten',smP:'Diese Zahlen sind erfunden und zeigen, was die App kann. Deine Daten bleiben unverändert.',smX:'Beispiel schließen',
dT:'Training',dR:'Ruhetag',kc:'kcal',left:'übrig',over:'über dem Ziel',plTR:'Training %1 · Ruhetag %2 kcal.',plSame:'Im Wochenschnitt ergibt das %.',plAuto:'Ein eingetragenes Training oder ein Rekord stellt den Tag automatisch um.',
sReal:'Grundlage: dein echter Verbrauch, % kcal.',sAvg:'Grundlage: Durchschnittsverbrauch aus 2 Wochen, % kcal.',sEst:'Grundlage: grobe Schätzung, % kcal. Mit mehr Daten wird sie genauer.',sMan:'Grundlage: dein eigenes Ziel, % kcal.',
plSet:'Ziel anpassen',plBase:'Durchschnittliches Tagesziel, kcal (leer = automatisch)',plCyc:'Unterschied zwischen Training und Ruhetag, kcal',
lE:'Gegessen, kcal',lP:'Eiweiß, g',lA:'Durch Aktivität verbrannt, kcal',lAdd:'Hinzufügen',lOpen:'+ Essen von Hand eintragen',lH:'Einträge hier werden zum Essen aus anderen Apps addiert.',tod:'Heute',yst:'Gestern',act:'Aktivität',
tK:'kcal pro Tag, ±%',tP:'Aus deinem Gewicht und Essen über % Tage berechnet, nicht aus einer Formel.',tMore:'Uhr und Telefon zeigen % kcal mehr.',tLess:'Uhr und Telefon zeigen % kcal weniger.',tSame:'Das stimmt mit Uhr und Telefon überein.',
tNo:'Noch zu wenig Daten. Sobald alle Punkte erfüllt sind, steht hier dein echter Energieverbrauch.',tNoise:'Dein Gewicht schwankt noch zu stark für eine genaue Zahl. Trage Gewicht und Essen noch ein paar Tage ein.',tN1:'Tage zwischen Messungen',tN2:'Gewichtsmessungen',tN3:'Tage mit Essen',tW:'Es zählen die letzten 28 Tage und Tage ab 800 kcal.',
wT:'Gewicht und Kraft sinken zusammen',wW:'Gewicht: % kg pro Woche',wS:'Kraft: %',wP:'Vielleicht nimmst du zu schnell ab. Versuche 200–300 kcal mehr am Tag, mehr Eiweiß und mehr Erholung.',wX:'Verstanden, eine Woche ausblenden',
pMore:'Iss zur Erholung heute noch etwa % g Eiweiß',pOf:'Bisher %1 von %2 g',pDone:'Du hast heute schon genug Eiweiß',pNoW:'Trage dein Gewicht ein, um zu sehen, wie viel Eiweiß du nach einem Rekord brauchst.',pZero:'Heute noch kein Eiweiß eingetragen. Ziel: % g',
shB:'Woche teilen',shG:'Teilen',shS:'Story',shQ:'Quadrat',shW:'Gewicht zeigen',shF:'Teilen hat nicht geklappt. Versuche es noch einmal.',cT:'Meine Woche',cE:'kcal pro Tag im Schnitt',cW:'Gewicht diese Woche',cR:'neue Rekorde',cD:'Trainingstage',cB:'Bilanz pro Tag'},
it:{nD:'Oggi',nG:'Palestra',nP:'Progressi',nS:'Altro',nA:'Aggiungi',aF:'Cibo',aW:'Peso',aR:'Risultato in palestra',plan:'Obiettivo di oggi',log:'Aggiungi a mano',tdee:'Consumo reale',
stT:'Inizia in un minuto',stP:'Scrivi cosa hai mangiato oggi oppure guarda l’app con dati di esempio. Non devi collegare nulla.',stM:'Inserisco io',stS:'Mostra un esempio',stH:'Collega i dati sulla salute',
smT:'Dati di esempio',smP:'Questi numeri sono inventati per mostrare cosa fa l’app. I tuoi dati non cambiano.',smX:'Chiudi l’esempio',
dT:'Allenamento',dR:'Riposo',kc:'kcal',left:'rimaste',over:'oltre l’obiettivo',plTR:'Allenamento %1 · riposo %2 kcal.',plSame:'In media settimanale fa %.',plAuto:'Un allenamento o un record registrato cambia il giorno da solo.',
sReal:'Base: il tuo consumo reale, % kcal.',sAvg:'Base: consumo medio di 2 settimane, % kcal.',sEst:'Base: stima approssimativa, % kcal. Migliora con più dati.',sMan:'Base: l’obiettivo che hai impostato, % kcal.',
plSet:'Regola l’obiettivo',plBase:'Obiettivo medio al giorno, kcal (vuoto = auto)',plCyc:'Differenza tra allenamento e riposo, kcal',
lE:'Assunte, kcal',lP:'Proteine, g',lA:'Bruciate con attività, kcal',lAdd:'Aggiungi',lOpen:'+ Aggiungi cibo a mano',lH:'Ciò che scrivi qui si somma al cibo di altre app.',tod:'Oggi',yst:'Ieri',act:'attività',
tK:'kcal al giorno, ±%',tP:'Calcolato dal tuo peso e dal cibo in % giorni, non da una formula.',tMore:'Orologio e telefono mostrano % kcal in più.',tLess:'Orologio e telefono mostrano % kcal in meno.',tSame:'Coincide con orologio e telefono.',
tNo:'Dati ancora insufficienti. Quando tutte le voci saranno complete, qui apparirà il tuo vero consumo.',tNoise:'Il peso oscilla ancora troppo per un numero preciso. Registra peso e cibo per qualche altro giorno.',tN1:'Giorni tra le pesate',tN2:'Pesate',tN3:'Giorni con cibo registrato',tW:'Contano gli ultimi 28 giorni e i giorni da 800 kcal.',
wT:'Peso e forza calano insieme',wW:'Peso: % kg a settimana',wS:'forza: %',wP:'Forse stai dimagrendo troppo in fretta. Prova ad aggiungere 200–300 kcal al giorno, più proteine e più riposo.',wX:'Capito, nascondi per una settimana',
pMore:'Per recuperare mangia oggi ancora circa % g di proteine',pOf:'Finora %1 di %2 g',pDone:'Oggi hai già abbastanza proteine',pNoW:'Registra il tuo peso per vedere quante proteine mangiare dopo un record.',pZero:'Oggi nessuna proteina registrata. Obiettivo: % g',
shB:'Condividi la settimana',shG:'Condividi',shS:'Storia',shQ:'Quadrato',shW:'Mostra il peso',shF:'Condivisione non riuscita. Riprova.',cT:'La mia settimana',cE:'kcal al giorno in media',cW:'peso in settimana',cR:'nuovi record',cD:'giorni di allenamento',cB:'Bilancio per giorno'},
fr:{nD:'Jour',nG:'Salle',nP:'Progrès',nS:'Plus',nA:'Ajouter',aF:'Repas',aW:'Poids',aR:'Résultat en salle',plan:'Objectif du jour',log:'Ajouter à la main',tdee:'Dépense réelle',
stT:'Commence en une minute',stP:'Note ce que tu as mangé aujourd’hui ou découvre l’app avec un exemple. Rien à connecter.',stM:'Je note moi-même',stS:'Voir un exemple',stH:'Connecter les données de santé',
smT:'Données d’exemple',smP:'Ces chiffres sont inventés pour montrer l’app. Tes propres données ne changent pas.',smX:'Fermer l’exemple',
dT:'Entraînement',dR:'Repos',kc:'kcal',left:'restantes',over:'au-dessus',plTR:'Entraînement %1 · repos %2 kcal.',plSame:'En moyenne sur la semaine : %.',plAuto:'Un entraînement ou un record noté change le jour automatiquement.',
sReal:'Base : ta dépense réelle, % kcal.',sAvg:'Base : dépense moyenne sur 2 semaines, % kcal.',sEst:'Base : estimation approximative, % kcal. Elle s’affine avec plus de données.',sMan:'Base : l’objectif que tu as fixé, % kcal.',
plSet:'Régler l’objectif',plBase:'Objectif moyen par jour, kcal (vide = auto)',plCyc:'Écart entre entraînement et repos, kcal',
lE:'Consommées, kcal',lP:'Protéines, g',lA:'Dépensées par l’activité, kcal',lAdd:'Ajouter',lOpen:'+ Ajouter un repas à la main',lH:'Ce que tu notes ici s’ajoute aux repas des autres apps.',tod:'Aujourd’hui',yst:'Hier',act:'activité',
tK:'kcal par jour, ±%',tP:'Calculé avec ton poids et tes repas sur % jours, pas avec une formule.',tMore:'La montre et le téléphone affichent % kcal de plus.',tLess:'La montre et le téléphone affichent % kcal de moins.',tSame:'Cela correspond à la montre et au téléphone.',
tNo:'Pas encore assez de données. Quand chaque ligne sera complète, ta vraie dépense apparaîtra ici.',tNoise:'Ton poids varie encore trop pour un chiffre précis. Continue à noter poids et repas quelques jours.',tN1:'Jours entre les pesées',tN2:'Pesées',tN3:'Jours avec repas notés',tW:'Compte les 28 derniers jours et les jours dès 800 kcal.',
wT:'Le poids et la force baissent ensemble',wW:'Poids : % kg par semaine',wS:'force : %',wP:'Tu perds peut-être du poids trop vite. Essaie 200–300 kcal de plus par jour, plus de protéines et de repos.',wX:'Compris, masquer une semaine',
pMore:'Pour récupérer, mange encore environ % g de protéines aujourd’hui',pOf:'Déjà %1 sur %2 g',pDone:'Tu as déjà assez de protéines aujourd’hui',pNoW:'Note ton poids pour voir combien de protéines manger après un record.',pZero:'Aucune protéine notée aujourd’hui. Objectif : % g',
shB:'Partager ma semaine',shG:'Partager',shS:'Story',shQ:'Carré',shW:'Afficher le poids',shF:'Partage impossible. Réessaie.',cT:'Ma semaine',cE:'kcal par jour en moyenne',cW:'poids cette semaine',cR:'nouveaux records',cD:'jours d’entraînement',cB:'Bilan par jour'},
es:{nD:'Hoy',nG:'Gym',nP:'Progreso',nS:'Más',nA:'Añadir',aF:'Comida',aW:'Peso',aR:'Resultado del gimnasio',plan:'Objetivo de hoy',log:'Añadir a mano',tdee:'Gasto real',
stT:'Empieza en un minuto',stP:'Anota lo que has comido hoy o mira la app con datos de ejemplo. No hace falta conectar nada.',stM:'Lo anoto yo',stS:'Ver un ejemplo',stH:'Conectar datos de salud',
smT:'Datos de ejemplo',smP:'Estas cifras son inventadas para mostrar la app. Tus datos no cambian.',smX:'Cerrar el ejemplo',
dT:'Entreno',dR:'Descanso',kc:'kcal',left:'quedan',over:'por encima',plTR:'Entreno %1 · descanso %2 kcal.',plSame:'La media semanal es %.',plAuto:'Un entreno o un récord anotado cambia el día automáticamente.',
sReal:'Base: tu gasto real, % kcal.',sAvg:'Base: gasto medio de 2 semanas, % kcal.',sEst:'Base: estimación aproximada, % kcal. Mejora con más datos.',sMan:'Base: el objetivo que fijaste, % kcal.',
plSet:'Ajustar objetivo',plBase:'Objetivo medio al día, kcal (vacío = auto)',plCyc:'Diferencia entre entreno y descanso, kcal',
lE:'Consumidas, kcal',lP:'Proteínas, g',lA:'Quemadas con actividad, kcal',lAdd:'Añadir',lOpen:'+ Añadir comida a mano',lH:'Lo que anotes aquí se suma a la comida de otras apps.',tod:'Hoy',yst:'Ayer',act:'actividad',
tK:'kcal al día, ±%',tP:'Calculado con tu peso y comida de % días, no con una fórmula.',tMore:'El reloj y el teléfono muestran % kcal más.',tLess:'El reloj y el teléfono muestran % kcal menos.',tSame:'Coincide con el reloj y el teléfono.',
tNo:'Aún faltan datos. Cuando todo esté completo, aquí verás tu gasto real.',tNoise:'Tu peso aún varía demasiado para dar una cifra precisa. Sigue anotando peso y comida unos días más.',tN1:'Días entre pesajes',tN2:'Pesajes',tN3:'Días con comida anotada',tW:'Cuentan los últimos 28 días y los días desde 800 kcal.',
wT:'El peso y la fuerza bajan a la vez',wW:'Peso: % kg por semana',wS:'fuerza: %',wP:'Quizá estás adelgazando demasiado rápido. Prueba a sumar 200–300 kcal al día, más proteínas y más descanso.',wX:'Entendido, ocultar una semana',
pMore:'Para recuperarte, come hoy unos % g más de proteínas',pOf:'Llevas %1 de %2 g',pDone:'Hoy ya tienes suficientes proteínas',pNoW:'Anota tu peso para ver cuántas proteínas comer tras un récord.',pZero:'Hoy aún no hay proteínas anotadas. Objetivo: % g',
shB:'Compartir mi semana',shG:'Compartir',shS:'Historia',shQ:'Cuadrado',shW:'Mostrar peso',shF:'No se pudo compartir. Inténtalo de nuevo.',cT:'Mi semana',cE:'kcal al día de media',cW:'peso esta semana',cR:'nuevos récords',cD:'días de entreno',cB:'Balance por día'},
pt:{nD:'Hoje',nG:'Ginásio',nP:'Progresso',nS:'Mais',nA:'Adicionar',aF:'Comida',aW:'Peso',aR:'Resultado do ginásio',plan:'Meta de hoje',log:'Adicionar à mão',tdee:'Gasto real',
stT:'Começa num minuto',stP:'Regista o que comeste hoje ou vê a app com dados de exemplo. Não precisas de ligar nada.',stM:'Registo eu',stS:'Ver um exemplo',stH:'Ligar dados de saúde',
smT:'Dados de exemplo',smP:'Estes números são inventados para mostrar a app. Os teus dados não mudam.',smX:'Fechar o exemplo',
dT:'Treino',dR:'Descanso',kc:'kcal',left:'restantes',over:'acima da meta',plTR:'Treino %1 · descanso %2 kcal.',plSame:'A média semanal é %.',plAuto:'Um treino ou recorde registado muda o dia automaticamente.',
sReal:'Base: o teu gasto real, % kcal.',sAvg:'Base: gasto médio de 2 semanas, % kcal.',sEst:'Base: estimativa aproximada, % kcal. Melhora com mais dados.',sMan:'Base: a meta que definiste, % kcal.',
plSet:'Ajustar meta',plBase:'Meta média por dia, kcal (vazio = auto)',plCyc:'Diferença entre treino e descanso, kcal',
lE:'Consumidas, kcal',lP:'Proteínas, g',lA:'Queimadas com atividade, kcal',lAdd:'Adicionar',lOpen:'+ Adicionar comida à mão',lH:'O que registas aqui soma-se à comida de outras apps.',tod:'Hoje',yst:'Ontem',act:'atividade',
tK:'kcal por dia, ±%',tP:'Calculado com o teu peso e comida de % dias, não com uma fórmula.',tMore:'O relógio e o telefone mostram % kcal a mais.',tLess:'O relógio e o telefone mostram % kcal a menos.',tSame:'Coincide com o relógio e o telefone.',
tNo:'Ainda faltam dados. Quando tudo estiver completo, o teu gasto real aparece aqui.',tNoise:'O teu peso ainda varia demasiado para um número exato. Continua a registar peso e comida mais alguns dias.',tN1:'Dias entre pesagens',tN2:'Pesagens',tN3:'Dias com comida registada',tW:'Contam os últimos 28 dias e os dias a partir de 800 kcal.',
wT:'O peso e a força estão a cair juntos',wW:'Peso: % kg por semana',wS:'força: %',wP:'Talvez estejas a perder peso depressa demais. Experimenta mais 200–300 kcal por dia, mais proteínas e mais descanso.',wX:'Percebi, ocultar uma semana',
pMore:'Para recuperar, come hoje mais cerca de % g de proteínas',pOf:'Já tens %1 de %2 g',pDone:'Hoje já tens proteínas suficientes',pNoW:'Regista o teu peso para veres quantas proteínas comer após um recorde.',pZero:'Ainda sem proteínas registadas hoje. Meta: % g',
shB:'Partilhar a minha semana',shG:'Partilhar',shS:'História',shQ:'Quadrado',shW:'Mostrar peso',shF:'Não foi possível partilhar. Tenta novamente.',cT:'A minha semana',cE:'kcal por dia em média',cW:'peso esta semana',cR:'novos recordes',cD:'dias de treino',cB:'Balanço por dia'}};
Object.keys(T).forEach(function(l){var t=T[l];Object.assign(I[l],t);['plan','log','tdee'].forEach(function(k){I[l].names[k]=t[k]})});
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return'&#'+c.charCodeAt(0)+';'})}
function t1(k,a,b){return tx(k).replace('%1',a).replace('%2',b).replace('%',a)}
function dec(x,p){return Math.abs(x).toFixed(p==null?1:p).replace('.',S.lang==='en'?'.':',')}
function sgn(x,p){var s=dec(x,p);return(+s.replace(',','.')===0?'':x>0?'+':'\u2212')+s}
function ago(n){return ymd(ad(new Date(),-n))}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}

// ---- numbers -----------------------------------------------------------------------------------
// Weigh-ins of the last n days as points {x: day index, v: kg}.
function weighs(n){var o=[];for(var i=n;i>=0;i--){var v=S.wt[ago(i)];if(v>0)o.push({x:n-i,v:v})}return o}
// Least-squares line through the points: slope b per day and its standard error.
function line(P){var n=P.length,mx=0,my=0,sxx=0,sxy=0,sse=0;P.forEach(function(p){mx+=p.x/n;my+=p.v/n});P.forEach(function(p){sxx+=(p.x-mx)*(p.x-mx);sxy+=(p.x-mx)*(p.v-my)});if(!sxx)return null;var b=sxy/sxx;
P.forEach(function(p){var r=p.v-my-b*(p.x-mx);sse+=r*r});return{b:b,se:n>2?Math.max(.3,Math.sqrt(sse/(n-2)))/Math.sqrt(sxx):Infinity}}
var KG=7700,WIN=28,NEED=[14,4,10];
// Real daily energy use = average food minus what the weight change stored or released (7700 kcal per kg).
// have = [days between first and last weigh-in, weigh-ins, days with food]; v is null until all are enough.
function realUse(){var P=weighs(WIN),f=P.length?P[0].x:0,l=P.length?P[P.length-1].x:0,E=[],W=[],all=0;
for(var x=0;x<WIN;x++){var k=ago(WIN-x),e=eatOf(k);if(!(e>=800))continue;all++;if(x>=f&&x<l){E.push(e);if(S.fit[k]!=null&&S.rest[k]>500)W.push(spent(k))}}
var span=l-f,out={have:[span,P.length,P.length>1?E.length:all],v:null,days:span};
if(span<NEED[0]||P.length<NEED[1]||E.length<NEED[2]||l<WIN-10)return out;
if(E.length<span*.6){out.need=Math.ceil(span*.6);return out}
var L=line(P),m=E.reduce(function(a,b){return a+b},0)/E.length,sd=Math.sqrt(E.reduce(function(a,b){return a+(b-m)*(b-m)},0)/(E.length-1)),miss=1-E.length/span;
var er=1.96*Math.sqrt(Math.pow(L.se*KG,2)+sd*sd/E.length*miss),v=m-L.b*KG;
if(er>400||v<1000||v>7000){out.noise=1;return out}
out.v=Math.round(v/10)*10;out.err=Math.max(50,Math.round(er/10)*10);
if(W.length>=E.length/2)out.watch=Math.round(W.reduce(function(a,b){return a+b},0)/W.length);return out}
// Average daily target before splitting it between training and rest days.
function baseTarget(){if(S.base>0)return{v:S.base,m:S.base,s:'sMan'};var c=CORR[S.preset],off=(c[0]+c[1])/2,r=realUse(),m,s;
if(r.v){m=r.v;s='sReal'}else{var a=[];for(var i=1;i<=14;i++){var k=ago(i);if(S.fit[k]!=null&&S.rest[k]>500)a.push(spent(k))}
if(a.length>=5){m=Math.round(a.reduce(function(x,y){return x+y},0)/a.length/10)*10;s='sAvg'}else{m=Math.round(restBase()*.14)*10;s='sEst'}}
return{v:m+off,m:m,s:s}}
function isTrain(k){return S.dt[k]?S.dt[k]==='t':S.wk[k]>0||recOn(k)}
// Training days get more and rest days less, weighted by how often the person trains, so the week keeps its average.
function target(){var B0=baseTarget(),n=0,tr=0,lo=S.prof&&S.prof.s==='m'?1500:1200,seen=false;for(var i=28;i>=1;i--){var k=ago(i);if(fitOf(k)!=null||eatOf(k)!=null||wkOf(k)>0)seen=true;if(seen){n++;if(isTrain(k))tr++}}
var p=n>=7?clamp(tr/n,.1,.9):3/7,r5=function(x){return Math.round(x/10)*10},T=r5(B0.v+S.cyc*(1-p)),R=r5(B0.v-S.cyc*p),low=T<lo||R<lo;T=Math.max(lo,T);R=Math.max(lo,R);
var on=isTrain(ago(0));return{t:T,r:R,on:on,v:on?T:R,avg:r5(B0.v),low:low,m:B0.m,s:B0.s}}
function protGoal(){var w=lastWt();return w?Math.min(220,Math.round(w*{cut:2,maint:1.6,bulk:1.8}[S.preset]/5)*5):null}
function better(a,b){return a.w>b.w||(a.w===b.w&&a.r>b.r)}
// Entries that beat everything logged before them for the same exercise, from the given day on.
function records(from){var o=[];Object.keys(S.rec).forEach(function(n){var b=null,hit={};S.rec[n].forEach(function(e){if(!b||better(e,b)){if(b&&e.d>=from)hit[e.d]={n:n,d:e.d,w:e.w,r:e.r};b=e}});Object.keys(hit).forEach(function(d){o.push(hit[d])})});return o.sort(function(a,b){return a.d<b.d?1:-1})}
// Strength now (best set of the last 2 weeks) against the 6 weeks before, by estimated one-rep max.
function strength(){var a=ago(13),b=ago(55),ch=[];Object.keys(S.rec).forEach(function(n){var now=0,was=0;S.rec[n].forEach(function(e){var m=e.w*(1+Math.min(e.r,12)/30);if(e.d>=a)now=Math.max(now,m);else if(e.d>=b)was=Math.max(was,m)});if(now&&was)ch.push({n:n,c:(now/was-1)*100})});
if(!ch.length)return null;return{c:ch.reduce(function(s,x){return s+x.c},0)/ch.length,down:ch.filter(function(x){return x.c<=-2.5}).length/ch.length}}
function falling(){if(S.wsn&&S.wsn>ago(7))return null;var P=weighs(21);if(P.length<4||P[P.length-1].x-P[0].x<10||P[P.length-1].x<14)return null;
var L=line(P),wk=L.b*7,s=strength();if(!s||s.c>-2.5||s.down<=.5||wk>-.0025*lastWt())return null;return{w:wk,s:s.c}}
window.COACH={realUse:realUse,target:target,falling:falling,records:records,protGoal:protGoal};

// ---- blocks ------------------------------------------------------------------------------------
var SMP=null,LO=false,LD=0,PO=false,LAST=null;
function fresh(){return !SMP&&window.isFresh&&window.isFresh()}
function bar(v,m,c){return '<div class="pbar"><i class="'+(c||(v>m*1.02?'ov':''))+'" style="width:'+Math.round(clamp(v/m,0,1)*100)+'%"></i></div>'}
B.plan=function(){var g=target(),e=eatOf(ago(0))||0,d=g.v-e,P=protGoal(),mc=macOf(ago(0)),p=mc&&mc.p||0;
var h='<h2>'+NAMES.plan+'</h2><div class="card plan"><div class="seg"><button type="button" data-dt="t" class="'+(g.on?'sel':'')+'">'+tx('dT')+'</button><button type="button" data-dt="r" class="'+(g.on?'':'sel')+'">'+tx('dR')+'</button></div>';
h+='<div class="phd"><b>'+g.v+'<small>'+tx('kc')+'</small></b><div><b>'+Math.abs(d)+'</b>'+tx(d<0?'over':'left')+'</div></div>'+bar(e,g.v)+'<div class="plab"><span>'+tx('eaten')+'</span><span>'+e+' / '+g.v+'</span></div>';
if(P)h+=bar(p,P,'pr')+'<div class="plab"><span>'+tx('p')+'</span><span>'+p+' / '+P+tx('g')+'</span></div>';
h+='<p class="hint">'+(S.cyc?t1('plTR',g.t,g.r)+' '+(g.low?'':t1('plSame',g.avg)+' '):'')+t1(g.s,g.m)+'</p><button type="button" class="lnk" id="plT">'+tx('plSet')+'</button>';
if(PO)h+='<label>'+tx('plBase')+'<input id="plB" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="'+(S.base||'')+'"></label><label>'+tx('plCyc')+'</label><div class="seg" style="margin-top:8px">'+[0,150,300,500].map(function(c){return '<button type="button" data-cyc="'+c+'" class="'+(S.cyc===c?'sel':'')+'">'+c+'</button>'}).join('')+'</div><p class="hint">'+tx('plAuto')+'</p>';
return h+'</div>'};
B.log=function(){var auto=false,k=ago(LD),m=S.me[k]||{},f=m.f||[];for(var i=0;i<7;i++)if(S.eat[ago(i)]>0)auto=true;
var h='<h2>'+NAMES.log+'</h2><div class="card logc" id="logc">';
if(auto&&!LO&&!f.length)return h+'<button type="button" class="lopen" id="lOpen">'+tx('lOpen')+'</button></div>';
var d=ad(new Date(),-LD);h+='<div class="lday"><button type="button" data-ld="1" aria-label="‹"'+(LD>=27?' disabled':'')+'>‹</button><span>'+(LD===0?tx('tod'):LD===1?tx('yst'):DN[d.getDay()]+', '+d.getDate()+' '+MN[d.getMonth()])+'</span><button type="button" data-ld="-1" aria-label="›"'+(LD?'':' disabled')+'>›</button></div>';
f.forEach(function(x,i){h+='<div class="li"><b>'+[x.e?x.e+' '+tx('kc'):'',x.p?tx('p').toLowerCase()+' '+x.p+tx('g'):''].filter(Boolean).join(' · ')+'</b><button type="button" data-lx="'+i+'" aria-label="×">×</button></div>'});
if(m.a>0)h+='<div class="li"><b>'+tx('act')+' '+m.a+' '+tx('kc')+'</b><button type="button" data-lx="a" aria-label="×">×</button></div>';
var inp=function(id,t,c){return '<input id="'+id+'" class="'+(c||'')+'" type="text" inputmode="decimal" maxlength="6" autocomplete="off" placeholder="'+tx(t)+'" aria-label="'+tx(t)+'">'};
return h+'<div class="lf">'+inp('lE','lE')+inp('lP','lP')+(S.fit[k]==null&&!(m.a>0)?inp('lA','lA','w2'):'')+'<button type="button" class="btn" id="lAdd">'+tx('lAdd')+'</button></div>'+(auto?'<p class="hint">'+tx('lH')+'</p>':'')+'</div>'};
B.tdee=function(){var r=realUse(),h='<h2>'+NAMES.tdee+'</h2><div class="card tde">';
if(r.v){h+='<div class="bal">'+r.v+'<small>'+t1('tK',r.err)+'</small></div><p class="hint" style="text-align:center">'+t1('tP',r.days)+'</p>';
if(r.watch){var d=Math.round((r.watch-r.v)/10)*10;h+='<p class="hint" style="text-align:center">'+(Math.abs(d)<=r.err?tx('tSame'):t1(d>0?'tMore':'tLess',Math.abs(d)))+'</p>'}}
else if(r.noise)h+='<p class="hint" style="margin:0">'+tx('tNoise')+'</p>';
else h+='<p class="hint" style="margin:0">'+tx('tNo')+'</p><ul>'+['tN1','tN2','tN3'].map(function(k,i){var n=i===2&&r.need||NEED[i],v=r.have[i];return '<li class="'+(v>=n?'ok':'')+'"><span>'+tx(k)+'</span><b>'+(v>=n?'✓ ':'')+v+' / '+n+'</b></li>'}).join('')+'</ul><p class="hint">'+tx('tW')+'</p>';
return h+'</div>'};
var _rec=B.rec;B.rec=function(){var h=_rec();if(!records(ago(0)).length||h.indexOf('id="rAddT"')<0)return h;
var g=protGoal(),mc=macOf(ago(0)),p=mc&&mc.p||0,s;if(!g)s='<b>'+tx('pNoW')+'</b>';else if(!p)s='<b>'+t1('pZero',g)+'</b>';else if(p>=g-4)s='<b>'+tx('pDone')+'</b><span>'+t1('pOf',p,g)+'</span>';else s='<b>'+t1('pMore',Math.round((g-p)/5)*5)+'</b><span>'+t1('pOf',p,g)+'</span>';
return h.replace(/<button type="button" class="radd" id="rAddT">/,function(x){return(h.indexOf('class="rnew"')<0?'<div class="rnew">'+tx('rNew')+'</div>':'')+'<div class="rprot">'+s+'</div>'+x})};
var _rev=B.review;B.review=function(){return _rev().replace(/<\/div>$/,'<button type="button" class="shb" id="shB">'+tx('shB')+'</button></div>')};
// On an empty phone show the start card and the entry forms, not a column of dashes.
// Each block lives on one of three screens; Settings still decides its order and whether it is shown.
var VIEW='day',GROUP={rings:'day',plan:'day',log:'day',rec:'gym',week:'prog',review:'prog',weight:'prog',tdee:'prog',cons:'prog',stats:'prog'};
function shown(id){return fresh()?{day:['log','weight'],gym:['rec'],prog:['weight']}[VIEW].indexOf(id)>=0:GROUP[id]===VIEW}
Object.keys(GROUP).forEach(function(id){var f=B[id];B[id]=function(){return shown(id)?f():''}});

var _home=home;home=function(){_home();var H=$('home'),c=document.createElement('div');
if(SMP){c.className='card smp';c.innerHTML='<b>'+tx('smT')+'</b><p class="hint">'+tx('smP')+'</p><button type="button" class="btn alt" id="smX">'+tx('smX')+'</button>';H.insertBefore(c,H.firstChild);if(VIEW==='day')warn(H,c.nextSibling);return}
if(VIEW!=='day'){var on=H.querySelector('.onb');if(on)on.remove();return}
warn(H,H.firstChild)};
// Shown above the other blocks of the Today screen, in the sample too.
function warn(H,at){var w=falling();if(w){var c=document.createElement('div');c.className='card warn';c.innerHTML='<h3>'+tx('wT')+'</h3><p><b>'+t1('wW',sgn(w.w))+' · '+t1('wS',sgn(w.s,0)+'%')+'</b></p><p>'+tx('wP')+'</p><button type="button" class="lnk" id="wX">'+tx('wX')+'</button>';H.insertBefore(c,at)}}
function numIn(id,max){var i=$(id);if(!i)return 0;i.style.borderColor='';var s=i.value.trim().replace(',','.');if(!s)return 0;var v=/^\d+(\.\d*)?$/.test(s)?Math.round(parseFloat(s)):NaN;if(v>=0&&v<=max)return v;i.style.borderColor='#FF6B8B';return null}
$('home').addEventListener('click',function(e){var t=e.target,q,k;
if(q=t.closest('[data-dt]')){k=ago(0);delete S.dt[k];if(isTrain(k)!==(q.dataset.dt==='t'))S.dt[k]=q.dataset.dt;save();home();return}
if(t.id==='plT'){PO=!PO;home();return}
if(q=t.closest('[data-cyc]')){S.cyc=+q.dataset.cyc;save();home();return}
if(t.id==='lOpen'){LO=true;home();$('lE').focus();return}
if(q=t.closest('[data-ld]')){LD=clamp(LD+ +q.dataset.ld,0,27);LO=true;home();return}
if(q=t.closest('[data-lx]')){k=ago(LD);var m=S.me[k];if(!m)return;if(q.dataset.lx==='a')m.a=0;else m.f.splice(+q.dataset.lx,1);if(!m.f.length&&!m.a)delete S.me[k];LO=true;save();home();return}
if(t.id==='lAdd'){var en=numIn('lE',15000),p=numIn('lP',1000),a=numIn('lA',10000);if(en==null||p==null||a==null)return;if(!en&&!p&&!a){$('lE').style.borderColor='#FF6B8B';return}
k=ago(LD);var d=S.me[k]||(S.me[k]={f:[],a:0});if(en||p)d.f.push({e:en,p:p});if(a)d.a=a;LO=true;save();home();return}
if(t.id==='wX'){S.wsn=ago(0);save();home();return}
if(t.id==='stMan'){addTo('food');return}
if(t.id==='stSmp'){sampleOn();return}
if(t.id==='smX'){sampleOff();return}
if(t.id==='shB')shareOpen()});
$('home').addEventListener('change',function(e){if(e.target.id!=='plB')return;var v=numIn('plB',9000);if(v==null)return;if(v&&v<800){$('plB').style.borderColor='#FF6B8B';return}S.base=v;save();home()});

// ---- sample data -------------------------------------------------------------------------------
// The person's own values wait in SMP while made-up ones are on screen; save() always writes their own.
var KEYS=['fit','eat','wk','mac','rest','wt','rec','recSel','plans','planSel','me','dt','base','cyc','goal','preset','src','wh','wsn'];
var _save=save;save=function(){if(!SMP)return _save();try{localStorage.setItem('fit1',JSON.stringify(Object.assign({},S,SMP)))}catch(e){}};
function sampleOn(){if(SMP)return;SMP={};KEYS.forEach(function(k){SMP[k]=S[k]});
var ru=function(i){var v=Math.sin(i*12.9898+4.1)*43758.5453;return v-Math.floor(v)};
// One story on every screen: eating too little for a month, so weight and the big lifts fall together,
// while one lighter exercise still gets a record today.
KEYS.forEach(function(k){S[k]=k==='plans'?[]:k==='planSel'?-1:k==='recSel'||k==='wsn'?'':k==='base'?0:k==='cyc'?300:k==='goal'?74:k==='preset'?'cut':{}});
for(var i=0;i<98;i++){var k=ago(i),wd=ad(new Date(),-i).getDay(),tr=[1,3,5].indexOf(wd)>=0&&ru(i)>.12;
S.rest[k]=Math.round(1760+ru(i+200)*60);S.fit[k]=Math.round((tr?920:640)+ru(i+300)*180);S.eat[k]=Math.round((tr?2230:1950)+ru(i+400)*200)-(i<30?420:0);S.wk[k]=tr?1:0;
S.mac[k]={p:Math.round(125+ru(i+500)*30),f:Math.round(62+ru(i+600)*18),c:Math.round(205+ru(i+700)*50)-(i<30?105:0),k:Math.round(22+ru(i+800)*10)};
if(i%2===0)S.wt[k]=Math.round((78.2+Math.min(i,30)*.11+Math.max(i-30,0)*.04+(ru(i+900)-.5)*.6)*10)/10}
var t=ago(0),h=clamp(new Date().getHours()/24,.35,1);S.wk[t]=1;S.rest[t]=Math.round(1780*h);S.fit[t]=Math.round(900*h);S.eat[t]=1290;S.mac[t]={p:88,f:42,c:140,k:15};
var X=S.lang==='uk'?['Жим лежачи','Присід','Станова тяга','Тяга верхнього блоку']:['Bench press','Squat','Deadlift','Lat pulldown'];
S.rec[X[0]]=[[44,80,6],[30,82.5,5],[16,80,5],[4,77.5,4]].map(re);S.rec[X[1]]=[[42,105,6],[25,107.5,5],[6,102.5,4]].map(re);S.rec[X[2]]=[[39,130,5],[20,130,5],[8,125,4]].map(re);S.rec[X[3]]=[[37,55,8],[19,57.5,8],[0,60,8]].map(re);S.recSel=X[3];
function re(x){return{d:ago(x[0]),w:x[1],r:x[2]}}
LD=0;LO=PO=false;prDraw();go('day')}
function sampleOff(){if(!SMP)return;KEYS.forEach(function(k){S[k]=SMP[k]});SMP=null;LD=0;LO=PO=false;if(LAST){var D=LAST;LAST=null;_ha(D)}prDraw();home()}
var _ha=window.healthApply;if(_ha)window.healthApply=function(D){if(!SMP)return _ha(D);LAST=D;
// Real numbers arrived while the sample was open: show those instead.
for(var i=0;i<14;i++){var d=D[ago(i)];if(d&&(d.a>0||d.e>0)){sampleOff();return}}};
// Copying or restoring a backup is always about the person's own data.
['exp','imb'].forEach(function(id){var f=$(id).onclick;$(id).onclick=function(){sampleOff();return f.apply(this,arguments)}});
var _bi=$('bk').oninput;$('bk').oninput=function(){sampleOff();return _bi.apply(this,arguments)};

// ---- weekly share card -------------------------------------------------------------------------
var SH={f:'story',c:null,w:true};
function weekData(){var W=last(7),E=[],D=wtTrend(),w=null;W.forEach(function(x){var e=eatOf(x.k);if(e!=null)E.push(e);x.t=wkOf(x.k)>0});
if(D&&D.n>=2&&D.days.length>7&&D.days.slice(-7).some(function(d){return d.v!=null})){var L=D.days;w=L[L.length-1].t-L[L.length-8].t}
return{W:W,eat:E.length?Math.round(E.reduce(function(a,b){return a+b},0)/E.length):null,w:w,rec:records(ago(6)),tr:W.filter(function(x){return x.t}).length}}
function mix(c,o,p){var a=parseInt(c.slice(1),16),b=parseInt(o.slice(1),16),r=function(s){return Math.round((a>>s&255)*(1-p)+(b>>s&255)*p)};return 'rgb('+r(16)+','+r(8)+','+r(0)+')'}
function draw(cv){var sq=SH.f==='square',W=1080,H=sq?1080:1920,c=SH.c,D=weekData(),x;cv.width=W;cv.height=H;x=cv.getContext('2d');
var F=function(s,w){x.font=(w||700)+' '+s+'px Tektur, sans-serif'},box=function(a,b,w,h,r){x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath()};
var text=function(s,a,b,size,col,wt,al,max){F(size,wt);while(max&&x.measureText(s).width>max&&size>16){size-=2;F(size,wt)}x.fillStyle=col;x.textAlign=al||'left';x.fillText(s,a,b)};
// background: accent gradient with oversized rings cropped by the edges
var g=x.createLinearGradient(0,0,W,H);g.addColorStop(0,mix(c,'#ffffff',.18));g.addColorStop(.55,c);g.addColorStop(1,mix(c,'#000000',.45));x.fillStyle=g;x.fillRect(0,0,W,H);
x.lineCap='round';[[W*.98,H*.04,330,70,.22],[W*.98,H*.04,190,44,.3],[W*.02,H*.97,380,84,.2],[W*.02,H*.97,220,44,.28]].forEach(function(r){x.beginPath();x.arc(r[0],r[1],r[2],.4,5.6);x.lineWidth=r[3];x.strokeStyle='rgba(255,255,255,'+r[4]+')';x.stroke()});
var m=sq?56:84,cy=sq?56:250,ch=sq?968:1420,cw=W-2*m,p=m+(sq?52:60),iw=W-2*p,ink='#F2F2F7',mute='#9A9AA2';
x.save();x.shadowColor='rgba(0,0,0,.4)';x.shadowBlur=70;x.shadowOffsetY=24;x.fillStyle='#131316';box(m,cy,cw,ch,72);x.fill();x.restore();x.save();box(m,cy,cw,ch,72);x.clip();
var gl=x.createRadialGradient(W-m,cy,20,W-m,cy,620);gl.addColorStop(0,mix(c,'#131316',.45));gl.addColorStop(1,'rgba(19,19,22,0)');x.fillStyle=gl;x.fillRect(m,cy,cw,ch);x.restore();
// brand and dates
var y=cy+(sq?86:112),a0=D.W[0].d,a1=D.W[6].d,rng=a0.getDate()+(a0.getMonth()===a1.getMonth()?'':' '+MN[a0.getMonth()])+'–'+a1.getDate()+' '+MN[a1.getMonth()];
x.beginPath();x.arc(p+18,y-12,17,-1.2,3.9);x.lineWidth=9;x.strokeStyle=c;x.stroke();text('VeltroUp',p+52,y,38,ink,800);text(rng,W-p,y,32,ink,600,'right');
y+=sq?82:128;text(tx('cT'),p,y,sq?60:84,ink,800,'left',iw);
// average food
y+=sq?128:210;text(D.eat==null?'–':String(D.eat),p,y,sq?132:200,c,800,'left',iw);y+=sq?46:66;text(tx('cE'),p,y,sq?30:38,mute,600,'left',iw);
// tiles
var tl=[];if(SH.w)tl.push([D.w==null?'–':sgn(D.w)+' '+tx('kg'),tx('cW')]);tl.push([String(D.rec.length),tx('cR')],[D.tr+'/7',tx('cD')]);
y+=sq?34:58;var gp=18,tw=(iw-gp*(tl.length-1))/tl.length,th=sq?136:178,ls=sq?26:32;F(ls,600);while(ls>18&&tl.some(function(q){return x.measureText(q[1]).width>tw-36})){ls--;F(ls,600)}tl.forEach(function(q,i){var a=p+i*(tw+gp);x.fillStyle='rgba(255,255,255,.07)';box(a,y,tw,th,32);x.fill();text(q[0],a+18,y+(sq?68:88),sq?46:58,ink,800,'left',tw-36);text(q[1],a+18,y+(sq?108:138),ls,mute,600,'left',tw-36)});y+=th;
// best record of the week
if(D.rec.length){var r=D.rec[0],s=r.n+' '+dec(r.w,r.w%1?1:0)+' '+tx('kg')+' × '+r.r;y+=sq?48:74;text('★ '+s,p,y,sq?30:40,'#FFD166',700,'left',iw)}
// balance bars, training days marked with a dot
var by=y+(sq?34:70),be=cy+ch-(sq?84:112);if(!sq){text(tx('cB'),p,by+12,32,mute,600);by+=50}var up=0,dn=0;D.W.forEach(function(q){up=Math.max(up,q.b||0);dn=Math.max(dn,-(q.b||0))});
// the zero line sits where the tallest surplus and the deepest deficit both fit
var hh=be-by-20,z=by+10+(up+dn?hh*up/(up+dn):hh/2),bw=(iw-6*22)/7;
D.W.forEach(function(q,i){var a=p+i*(bw+22),h=Math.max(10,Math.abs(q.b||0)/(up+dn||1)*hh);if(q.b==null){x.fillStyle='rgba(255,255,255,.14)';box(a,z-5,bw,10,5);x.fill()}else{x.fillStyle=q.b>0?'#FF9F6B':'#5AD1A1';box(a,q.b>0?z-h:z,bw,h,Math.min(16,h/2));x.fill()}
text(DN[q.d.getDay()],a+bw/2,be+(sq?40:52),sq?26:32,q.t?ink:mute,700,'center');if(q.t){x.beginPath();x.arc(a+bw/2,be+(sq?58:76),6,0,6.3);x.fillStyle=c;x.fill()}});
if(!sq)text('VeltroUp',W/2,H-110,44,'#fff',800,'center');
if(SMP){x.fillStyle='#FFD166';F(30,800);var lw=x.measureText(tx('smT')).width+56;box(W/2-lw/2,cy-28,lw,56,28);x.fill();text(tx('smT'),W/2,cy+11,30,'#000',800,'center')}}
function shareOpen(){if($('sheet'))return;if(!SH.c)SH.c=S.acc;var d=document.createElement('div');d.id='sheet';d.className='sheet';d.setAttribute('role','dialog');d.setAttribute('aria-label',tx('shB'));document.body.appendChild(d);
d.innerHTML='<button type="button" class="shx" aria-label="×">×</button><div class="shp"><canvas></canvas></div><div class="seg"><button type="button" data-sf="story">'+tx('shS')+'</button><button type="button" data-sf="square">'+tx('shQ')+'</button></div><div class="sho"><div class="sw">'+COLORS.map(function(c){return '<button type="button" data-sc="'+c+'" style="background:'+c+'" aria-label="'+c+'"></button>'}).join('')+'</div><label><input type="checkbox" id="shW"><span>'+tx('shW')+'</span></label></div><p class="hint" id="shM" style="margin:0 0 8px;text-align:center" hidden></p><button type="button" class="btn" id="shG">'+tx('shG')+'</button>';
var cv=d.querySelector('canvas'),up=function(){d.querySelectorAll('[data-sf]').forEach(function(b){b.classList.toggle('sel',b.dataset.sf===SH.f)});d.querySelectorAll('[data-sc]').forEach(function(b){b.classList.toggle('sel',b.dataset.sc===SH.c)});$('shW').checked=SH.w;draw(cv)};up();
if(document.fonts&&document.fonts.load)Promise.all([600,700,800].map(function(w){return document.fonts.load(w+' 40px Tektur','Аa')})).then(function(){if($('sheet'))up()},function(){});
d.onclick=function(e){var t=e.target;if(t.closest('.shx')){shareClose();return}if(t.dataset.sf){SH.f=t.dataset.sf;up();return}if(t.dataset.sc){SH.c=t.dataset.sc;up();return}
if(t.id==='shG'){$('shM').hidden=true;var u=cv.toDataURL('image/png');if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage('share:'+u.slice(u.indexOf(',')+1));else{var a=document.createElement('a');a.href=u;a.download='veltroup-week.png';a.click()}}};
$('shW').onchange=function(){SH.w=$('shW').checked;up()}}
function shareClose(){var d=$('sheet');if(d)d.remove()}
window.shareResult=function(ok){var m=$('shM');if(m&&!ok){m.textContent=tx('shF');m.hidden=false}};
var _bk=hwBack;hwBack=function(){if($('sheet')){shareClose();return true}return _bk()};

// ---- bottom bar --------------------------------------------------------------------------------
var nav=document.querySelector('nav'),NB={day:'n1',gym:'nG',prog:'nP'};
function ico(p,z){return '<svg viewBox="0 0 24 24" width="'+(z||24)+'" height="'+(z||24)+'" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'}
var IC={day:'<path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7.5a4.5 4.5 0 1 0 4.5 4.5"/>',gym:'<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',prog:'<path d="M4 19V5M4 19h16"/><path d="M7.5 14.5l4-4 3 2.5 5-6"/>',set:'<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',add:'<path d="M12 5v14M5 12h14"/>',food:'<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21v-8M17 13c-2 0-2.500-2-2.500-4.500S15.500 3 17 3z"/>',kg:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 10a5 5 0 0 1 8 0M12 10l1.500-2"/>'};
['nG','nAdd','nP'].forEach(function(id){var b=document.createElement('button');b.id=id;b.type='button';nav.insertBefore(b,$('n2'));b.setAttribute(id==='nAdd'?'aria-expanded':'aria-current','false')});
function bar2(){[['n1','day','nD'],['nG','gym','nG'],['nP','prog','nP'],['n2','set','nS']].forEach(function(x){$(x[0]).innerHTML=ico(IC[x[1]])+'<span></span>';$(x[0]).lastChild.textContent=tx(x[2]);$(x[0]).setAttribute('aria-label',tx(x[2]))});$('nAdd').innerHTML=ico(IC.add,28);$('nAdd').setAttribute('aria-label',tx('nA'))}
function gymTab(){var on=S.lay.some(function(b){return b.id==='rec'&&b.on});$('nG').hidden=!on;if(!on&&VIEW==='gym')VIEW='day'}
var _tab=tab;tab=function(k){addMenu(false);gymTab();TABS.home[1]=NB[VIEW];Object.keys(NB).forEach(function(v){$(NB[v]).setAttribute('aria-current','false')});_tab(k)};
function go(v){VIEW=v;home();tab('home');document.querySelector('main').scrollTop=0}
$('n1').onclick=function(){go('day')};$('nG').onclick=function(){go('gym')};$('nP').onclick=function(){go('prog')};
function addMenu(on){var m=$('addM');if(!on){if(m){m.remove();$('addBack').remove();$('nAdd').setAttribute('aria-expanded','false')}return}
if(m)return;m=document.createElement('div');m.id='addM';m.className='addm';m.innerHTML=[['food','food','aF'],['weight','kg','aW'],['gym','gym','aR']].map(function(x){return '<button type="button" data-add="'+x[0]+'">'+ico(IC[x[1]])+tx(x[2])+'</button>'}).join('');
var b=document.createElement('div');b.id='addBack';b.onclick=function(){addMenu(false)};nav.parentNode.insertBefore(b,nav);nav.parentNode.insertBefore(m,nav);$('nAdd').setAttribute('aria-expanded','true');
m.onclick=function(e){var q=e.target.closest('[data-add]');if(q)addTo(q.dataset.add)}}
$('nAdd').onclick=function(){addMenu(!$('addM'))};
// Opens the right screen with the field ready to type in; a hidden block is switched back on.
function addTo(w){var id={food:'log',weight:'weight',gym:'rec'}[w],off=S.lay.filter(function(b){return b.id===id&&!b.on})[0];if(off){off.on=1;save();applyLang()}
if(w==='food'){LO=true;LD=0}go({food:'day',weight:'prog',gym:'gym'}[w]);
if(w==='gym'&&$('rpDone'))$('rpDone').click();if(w==='gym'&&$('rpCancel'))$('rpCancel').click();if(w==='gym'&&$('rAddT'))$('rAddT').click();
var f=$({food:'lE',weight:'wIn',gym:'rEx'}[w]);if(f){f.scrollIntoView({block:'center'});f.focus()}}
var _bk2=hwBack;hwBack=function(){if($('addM')){addMenu(false);return true}if(_bk2())return true;if(VIEW!=='day'){go('day');return true}return false};
var _al=applyLang;applyLang=function(){_al.apply(this,arguments);bar2();gymTab()};
$('lay').addEventListener('click',function(){setTimeout(gymTab,0)});if($('recOn'))$('recOn').addEventListener('change',function(){setTimeout(gymTab,0)});
window.COACH.go=go;bar2();gymTab();layout();go('day')})();
</script>
`;
