# SkiftKollen

SkiftKollen är ett svenskt, mobilanpassat webbverktyg för att planera arbets- och ledighetspass inom ett skiftlag, se aktuell status i realtid och spara beräknade skift i en historik. Appen innehåller också ett veckoschema för Lag 1 och Lag 2.

**Öppna appen:** https://leffet.github.io/SkiftKollen/

## Om denna dokumentation

Detta är utvecklarens referens för felsökning, underhåll och nya funktioner. Den beskriver befintlig kod, inte en önskelista. Första dokumentationen: 22 december 2026. Kodbas vid dokumentationstillfället: [ce7a6fa](https://github.com/LeffeT/SkiftKollen/commit/ce7a6fa1324c3494a63302f0f4322cc295498fa8).

Uppdatera README när funktioner, lagringsformat eller beräkningsregler ändras. Kontrollera alltid befintlig funktionalitet innan en ändring publiceras.

## 1. Teknik och filstruktur

Appen är en statisk webbapp byggd med HTML, CSS och vanlig JavaScript. Den har ingen byggprocess, serverdatabas, inloggning eller externa JavaScript-bibliotek. CSS och sidspecifik JavaScript ligger direkt i respektive HTML-fil. Båda sidor laddar den gemensamma JavaScript-filen.

| Fil | Ansvar |
| --- | --- |
| [index.html](index.html) | Startsida, skiftinställningar, namnlista, placering i gruppen, individuell vy, realtidsvisning och automatisk/manuell historiksparning. |
| [schema.html](schema.html) | Lagschema, ISO-veckor, val av år, veckoöversikt, lagvis historik och historikdetaljer. |
| [shift-history.js](shift-history.js) | Gemensam skiftberäkning, rotation för lagen, datumhantering, val av lag och läsning/skrivning av historik. Exponerar `window.ShiftHistory`. |
| [skiftkollen-32.png](skiftkollen-32.png) | Favicon (32 × 32). |
| [skiftkollen-180.png](skiftkollen-180.png) | Apple touch-ikon (180 × 180). |
| [skiftkollen-share.jpg](skiftkollen-share.jpg) | Förhandsvisningsbild vid delning av länken (1200 × 630 enligt sidornas metadata). |
| README.md | Denna dokumentation. |

Flöde:

```mermaid
flowchart TD
    A["index.html – inställningar och dagens lag"] --> B["shift-history.js – skiftberäkning"]
    B --> C["Gruppvy och personligt schema"]
    A --> D["localStorage – inställningar och namn"]
    B --> E["localStorage – skifthistorik"]
    F["schema.html – veckoschema"] --> B
    F --> E
    F --> G["Historik för datum och lag"]
```

Båda sidor måste ligga på samma webbursprung (protokoll, värd och port) för att dela lokal lagring. Behåll relativa navigeringslänkar och sökvägar så att GitHub Pages fungerar i undermappen `/SkiftKollen/`.

## 2. Startsidan – skiftplanering

### Inställningar och standardvärden

| Inställning | Standard | Tillåtna värden |
| --- | --- | --- |
| Skiftlängd | 12 h | 7, 7,5, 8, 10 eller 12 h (420, 450, 480, 600, 720 minuter) |
| Skiftstart | 06:00 | Lokal tid i formatet HH:mm |
| Antal personer | 5 | 1–40 |
| Jobbtid per omgång | 60 min | 1–720 hela minuter |
| Ledig tid per omgång | 90 min | 0–1440 hela minuter |
| Jobbar samtidigt | 2 | 1–40, aldrig fler än gruppen vid beräkning |
| Min plats | Första platsen | Internt nollbaserat index (0 till antal personer − 1) |
| Mitt lag | Automatiskt | 0 = automatiskt, 1 = Lag 1, 2 = Lag 2 |

`restoreSettings()` läser och validerar sparade värden; `saveSettings(patch)` uppdaterar delar utan att skriva över övriga inställningar. `saveInput()` sparar giltiga ändringar. `render()` skapar gruppens scheman på nytt. `pageshow` och `storage` används för att läsa om tillstånd efter sidnavigering eller ändringar från andra flikar.

### Namnlista och dagens lag

- Namnlistan (`namePool`) är återanvändbar. Namn anges radvis via **Ändra namnlista**. Tomma namn tas bort, namn trimmas, begränsas till 45 tecken och dubbletter tas bort.
- `roster` är tilldelningen av namn till gruppens numrerade platser; det är inte samma sak som namnlistan.
- Dra namn med mus eller finger, alternativt tryck först på namnet och sedan på platsen. `bindNameDrag()` hanterar pointer-händelser; `placeName()` placerar eller byter namn mellan platser. En person ska inte förekomma på flera platser.
- Om en redan vald person flyttas försöker appen behålla **Min plats** på samma namn så länge namnet finns kvar i en aktiv plats.
- **Töm laget** tömmer platserna men behåller namnlistan. Platser och lista sparas automatiskt. Dagens lag nollställs inte automatiskt vid datumbyte.
- Tomma platser visas som Person 1, Person 2 osv. Hela gruppen numreras från 1 till aktuellt antal personer. Interna index börjar på 0.

### Skiftberäkning

Den gemensamma funktionen `schedule(n,r,w,L,i,coverage)` i `shift-history.js` skapar ett återkommande arbets-/ledighetsmönster minut för minut:

- `n` = antal personer, `r` = ledig tid, `w` = jobbtid, `L` = skiftlängd (minuter), `i` = personens beräkningsindex.
- En omgång är `cycle = w + r`. Varje person förskjuts med `Math.ceil(i * cycle / n)` minuter.
- Arbete vid minut `t` avgörs av `(t - offset + cycle) % cycle < w`.
- Sammanhängande minuter med samma status slås ihop till perioder med `on` (true = jobb), `start` och `end` (exklusive slutminuten). `total` är summan av arbetsminuter, och `coverage` räknar bemanning per minut.
- Raderna sorteras därefter: de som jobbar vid start först, längst inledande jobb först; sedan de lediga, längst inledande ledighet sist. Namn kopplas till den **sorterade** platsordningen, inte till ursprungligt beräkningsindex. Bevara denna ordning även i historiken.
- Lediga minuter totalt = skiftlängd minus arbetsminuter. Slutstatus avgörs av sista perioden. En pågående period kapas vid skiftets slut.
- `calculate()` räknar ut ledig tid från önskad samtidig bemanning: `ledig tid = jobbtid × (antal personer − bemanning) / bemanning`. Resultatet avrundas till hela minuter. Exempel: 5 personer, 2 jobbar samtidigt, 60 min jobb ger 90 min ledigt. Vid andra kombinationer kan bemanningen variera på grund av förskjutning och avrundning; faktisk min/max-bemanning visas.

### Realtid och personlig vy

- Den blå sammanfattningsrutan för **Min plats** visar slutstatus, total jobb-/ledig tid och tidslinje.
- **Hela gruppen** visar motsvarande tidslinjer, numrerade rader och vald person.
- Den lodräta förloppsindikatorn (`.group-needle`) finns både i den blå rutan och på alla grupprader. `groupTick()` uppdaterar dem tillsammans och visar aktuell klocktid under pågående skift.
- `openSchedule(index)` väljer person, sparar vald plats och öppnar en HTML-dialog med samtliga perioder, aktuell jobb-/ledigstatus, nästa övergång och nedräkning. `tick()` visar aktuell period och dess förlopp.
- `refreshClock()` uppdaterar visningen varje sekund när sidan är synlig. Webbläsarens lokala klocka används. `elapsedShiftSeconds()` räknar modulo 24 timmar så nattpass fungerar över midnatt.
- Utanför skifttiden döljs indikatorerna. Tillbaka-knappen och webbläsarens bakåtknapp stänger persondialogen via History API.

## 3. Lagschema

`schema.html` visar veckans dagar, separat kolumn för Lag 1 och Lag 2, veckoarbetstid samt sparad historik. Skifttider och rotationsmönster ligger i `shift-history.js` så att kalendern och den automatiska lagtilldelningen använder samma underlag.

| Kod | Skift | Tid | Längd |
| --- | --- | --- | --- |
| F | FM | 07:00–14:00 | 7 h |
| X | FM 1 | 07:00–15:00 | 8 h |
| D | FM12 | 06:00–18:00 | 12 h |
| E | EM | 14:00–00:00 | 10 h |
| N | NATT12 | 18:00–06:00 | 12 h |
| S | NATT 7,5 | 18:00–01:30 | 7,5 h |

- `rotation` är en tio veckor lång upprepande plan för båda lagen. Varje sträng anger arbetsdagar med skiftkoder från måndag; resterande dagar är lediga.
- `plannedWeeks` omfattar veckorna 44–53 och 1–30. Övriga veckor saknar förinställt lagschema men kan visa historik. Rotation knyts i nuvarande kod till veckonummer, inte till ett särskilt år.
- `isoParts()`, `monday()`, `lastWeek()` hanterar ISO-veckonummer, årsskiften och 52/53 veckor. Kalenderdatum beräknas i UTC för att undvika lokala datumförskjutningar.
- Veckans totaltid är schemalagd skiftlängd utan rastavdrag. Nattpass visas på startdagen.
- Tryck på ett datum för all historik den dagen eller på ett lags cell för endast det laget. Kända poster markeras på rätt lagkolumn, äldre poster utan identifierbart lag visas på datumraden.
- Vald vecka och valt år sparas när användaren navigerar i kalendern.

## 4. Lokal sparning – viktig för bakåtkompatibilitet

All sparning sker i webbläsarens `localStorage`. Informationen är inte synkroniserad mellan mobiler, datorer eller olika webbläsarprofiler. Den kan försvinna om webbplatsdata rensas. Dela inte verkliga namn eller personlig historik i GitHub-commits, felrapporter eller exempeldata.

| Lagringsnyckel | Format och innehåll |
| --- | --- |
| `skiftkollen.shift` | JSON-objekt med `lag`, `lengthMin`, `start`, `count`, `minutes`, `rest`, `staff`, `person`. |
| `skiftkollen.dailyTeam` | JSON-objekt med `pool` (namnlista) och `slots` (tilldelade platser). |
| `skiftkollen.names` | Äldre JSON-array med namn/platser. Lästs som reserv om det nya lagformatet saknas; den äldre datan ska fortsatt kunna läsas. |
| `skiftkollen.shiftHistory.v1` | JSON-array av sparade skiftposter (se nedan). Delas av båda sidorna. |
| `skiftkollen.schemaWeek` | Veckonummer som sträng. |
| `skiftkollen.schemaYear` | ISO-år som sträng; äldre sparad vecka utan år tolkas mot närmaste ISO-år. |

Ändra aldrig nycklarnas namn, datatyper eller struktur utan att planera en migrering som behåller befintliga data. Undvik `localStorage.clear()`, som kan ta bort historik och andra webbplatsdata. Kryssa inte i rensning av lagring för att lösa ett visningsfel.

### Format för sparat skift

Förenklat exempel med en fiktiv person (perioderna täcker hela skiftet i detta enpersonsexempel):

```json
{
  "team": 2,
  "date": "2026-12-22",
  "start": "06:00",
  "lengthMin": 480,
  "workMin": 60,
  "restMin": 0,
  "selected": 0,
  "people": [
    {
      "name": "Person 1",
      "total": 480,
      "periods": [
        { "on": true, "start": 0, "end": 480 }
      ]
    }
  ],
  "source": "auto",
  "savedAt": "2026-12-22T05:30:00.000Z"
}
```

Datum är lokal startdag i formatet YYYY-MM-DD. `start` är lokal starttid, medan `savedAt` är ISO-tidsstämpel i UTC. Alla längder och relativa periodgränser anges i minuter. `selected` är nollbaserad. Historiken sparar en ögonblicksbild av hela skiftets beräknade schema, så senare namn- och inställningsändringar ska inte skriva om tidigare dagar.

### Automatisk sparning

`index.html` bygger `currentSnapshot` vid giltiga skiftinställningar.

1. Alla aktiva platser måste ha namn.
2. Skiftet måste pågå enligt `activeShiftDay()`. Vid nattpass efter midnatt används gårdagens startdatum.
3. `armedDay` ska motsvara pågående skift. Den sätts när den synliga sidan behandlar inställningarna/aktiveras.
4. `chooseTeam()` använder uttryckligt valt lag först. Vid Automatiskt används `inferTeam()`, som endast väljer ett lag när datum, starttid och längd matchar exakt och entydigt i lagschemat.
5. `upsertHistory()` sparar posten i historiknyckeln och visar statusmeddelande.

Automatisk sparning försöks vid renderingen av giltiga inställningar, var 15:e sekund när sidan är synlig samt vid sidbyte, dold sida och `pagehide`. `schema.html` anropar också `captureStoredShift()` vid öppning för att kunna återställa en saknad pågående historikpost från sparade inställningar och namn. Kalenderåterställningen ska inte skriva över en redan sparad aktuell post.

Appen kan inte garantera sparning när webbläsaren är helt stängd, enheten sover eller webbläsaren blockerar lokal lagring. Den registrerar inte verkligt utfört arbete i bakgrunden.

### Manuell efterregistrering och uppdateringar

- Under **Efterregistrera annan dag** kan man välja datum och spara aktuellt beräknat schema manuellt. Detta är inte den primära sparknappen.
- Historikens normala identitet är kombinationen startdatum + lag + starttid. Samma identitet uppdateras i stället för att dupliceras.
- Vid ändrad starttid kan automatisk sparning ersätta en entydigt överlappande pågående automatisk post för samma lag och dag. Manuell sparning gör inte denna överlappningskontroll.
- `comparable()` jämför väsentligt innehåll före skrivning. Oförändrade poster får inte en ny tidsstämpel vid varje autosparning.
- En post som tidigare sparats manuellt (eller saknar äldre källmarkering) behåller manuell källstatus vid uppdatering.
- `recordsOn(day,lag)` och `teamFor()` ansvarar för visningen per lag. Äldre poster utan giltigt lag kan härledas endast om skiftet matchar ett lag entydigt. Ändra inte filtreringen så att en post visas under båda lagen.
- Historikdialogen visar sparade perioder, totalt jobb/ledigt och vilken plats som var vald när skiftet sparades, oberoende av dagens namn.

## 5. Viktiga funktioner vid felsökning

| Problem | Börja kontrollera |
| --- | --- |
| Inställningar återställs vid omladdning | `readSettings`, `saveSettings`, `restoreSettings`, `saveInput` i index.html |
| Namn försvinner, kan inte flyttas eller dubbleras | `restoreTeam`, `saveTeam`, `placeName`, `editNames`, `bindNameDrag` i index.html |
| Fel arbets-/ledig tid eller gruppordning | `schedule` i shift-history.js; sortering i index.html och `buildSnapshot` |
| Fel klocka/förloppsindikator i grupp eller Min plats | `elapsedShiftSeconds`, `groupTick`, `tick`, `refreshClock` i index.html |
| Historiken sparas inte | `snapshotComplete`, `scheduleAuto`, `autoSave`, `activeShiftDay`, `chooseTeam`, `upsertHistory` |
| Dubbla skiftposter | `upsertHistory`, postens lag/datum/starttid och överlappningskontroll |
| Historik visas för fel lag | `teamFor`, `inferTeam`, `recordsOn`, `cell`, `showDay` |
| Veckor/datum blir fel | `isoParts`, `monday`, `lastWeek`, `restoreWeek` och `plannedWeeks` |
| Ingen ikon eller gammal delningsbild | Sidornas favicon/apple-touch-icon och Open Graph-metadata; kontrollera webbläsarens eller delningstjänstens cache |

## 6. Utveckling och publicering

1. Utgå från den senaste fungerande versionen av `main`. Gör gärna en separat Git-gren innan större ändringar.
2. Ändra endast det som behövs. Behåll befintliga funktioner, layout, mobilanpassning, filnamn och lagringskontrakt om inte annat beslutats.
3. Testa lokalt från repositoryts rot, exempelvis med `python3 -m http.server 8000`, och öppna http://localhost:8000/. Testa inte delad lokal lagring mellan sidor via enbart `file://`; beteendet kan variera.
4. Använd helst en separat webbläsarprofil eller testursprung med fiktiva namn och historik. Lokal testlagring är skild från den publicerade webbplatsens data.
5. Granska ändringarna med Git-diff och testa enligt checklistan nedan. Gör tydliga, små commits. Vid problem återställ den felaktiga kodändringen med Git-revert i stället för att rensa användarnas lagring.
6. Publicering sker via GitHub Pages. Kontrollera repositoryts Pages-inställningar vid behov. Efter ändring av den gemensamma JS-filen ska versionsparametern i **båda** HTML-filerna uppdateras konsekvent (nuvarande `shift-history.js?v=20261221c`). Navigeringslänkarna använder för närvarande `v=20261221d`; uppdatera relevanta cacheparametrar vid sidändringar.
7. Kontrollera den publicerade sidan i mobil och dator efter publicering. Uppdatera README vid funktionella ändringar och notera vad som har testats.

### Regressionstest inför varje uppgradering

- [ ] Samtliga skiftlängder 7, 7,5, 8, 10 och 12 timmar fungerar.
- [ ] Ändra starttid, antal, jobbtid, rast, bemanning, Min plats och Mitt lag; ladda om och gå till lagschemat och tillbaka. Alla giltiga inställningar finns kvar.
- [ ] 5 personer, 60 min jobb, 2 i samtidig bemanning ger 90 min ledigt; kontrollera även 1 person, noll ledighet och ojämna kombinationer.
- [ ] För varje person täcker perioderna hela skiftet utan luckor/överlapp; total jobb + ledigt = skiftlängd. Gruppens numrering är 1–N och ordningen är korrekt.
- [ ] Skapa namnlista, dra/tryck in namn, byt plats, ta bort namn, ändra antal personer och töm laget. Ingen aktiv person dubbleras; namnlistan finns kvar.
- [ ] Förloppsindikator visas och är synkron i Min plats och grupprader under skiftet. Kontrollera persondialogens nedräkning, övergång mellan jobb och ledigt, slutstatus och att indikatorer döljs utanför skiftet.
- [ ] Kontrollera ett 18:00–06:00-pass före och efter midnatt. Historikposten ska tillhöra startdagen.
- [ ] Autosparning under pågående skift med alla namn och valt lag. Kontrollera statusmeddelande, uppdatering utan dublett, samt att en saknad plats hindrar autosparning.
- [ ] Testa automatiskt lag med både entydig match och utebliven match. Valt lag ska ha företräde. För Lag 2 ska historikmarkering inte visas på Lag 1.
- [ ] Navigera till lagschema under pågående skift; kontrollera historiken. Testa manuell efterregistrering av annan dag och uppdatering av samma post.
- [ ] Ändra dagens namn och inställningar; kontrollera att tidigare sparade dagar är oförändrade. Testa äldre lokaldata utan nytt namnformat, lagfält eller sparat år.
- [ ] Växla kalendervecka och år, inklusive årsskifte och vecka 53 när den finns. Historik fungerar även utanför de planerade veckorna.
- [ ] Testa mobil (inklusive tryck, drag, scroll och Tillbaka), dator, navigeringslänkar och ikoner. Kontrollera webbläsarens konsol efter JavaScript-fel.

## 7. Nuvarande begränsningar och ändringsrisker

- Inga automatiserade tester finns i repositoryt vid dokumentationstillfället. Checklistan ovan är en rekommenderad manuell testplan, inte ett intyg på genomförda tester.
- Historiken visar beräknade scheman, inte uppmätt eller verifierad arbetstid. Ingen central backup eller synkronisering finns.
- Realtid och startdag använder lokal väggklocka; extra/förlorade timmar vid sommartidsomställning hanteras inte som verkligt förfluten tid.
- Två flikar kan samtidigt skriva lokal historik. Det finns ingen transaktionsmekanism och ingen konflikthantering mellan enheter.
- Lagschemat är hårdkodat och upprepas efter veckonummer. En framtida ändring av rotationsplanen måste samordnas med `inferTeam()` och äldre historik.
- Gruppsorteringen är för närvarande implementerad både i `render()` och `buildSnapshot()`. Håll dessa i synk så att historik och livevy inte får olika platsordning.

## Ändringslogg

| Datum | Ändring |
| --- | --- |
| 2026-12-22 | Första tekniska dokumentationen av befintlig kod, lagring, funktioner, felsökning och regressionstest. Ingen programkod ändrad. |
