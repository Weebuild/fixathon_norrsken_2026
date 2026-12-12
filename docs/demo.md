# Demot: Läckagevakten i en villa

Dokumentet har tre delar:

1. **Vad som händer i demot, i detalj:** vad som syns, vad koden gör och varför.
2. **Live-demon med riggen:** det fysiska kortet och klämventilen.
3. **Manus:** för juryn (6 min) och för videon (45–60 s).

Sidan är `dashboard/villa.html`. Kör `cd dashboard && python3 -m http.server 8000` och öppna http://localhost:8000/villa.html i Chrome eller Edge.

| Genväg | Vad den gör |
|---|---|
| `villa.html#demo` | Startar det automatiska demot direkt |
| `villa.html#roll=vvs` | Öppnar i VVS-läge (standard är Husägare) |
| `villa.html#leak=B3` | Startar en läcka på B3 efter inlärningen, utan textrutor |
| `villa.html#hidden` | Startar en dold läcka (rinnande WC) som bara nattflödet hittar |

---

## Del 1. Vad som händer i demot

Demot startas med **▶ Spela upp demo** eller `#demo`. Det tar cirka 45 sekunder. Textrutorna nere till vänster kommer på fasta tider. Själva förloppet (larm, avstängning, liter) räknas fram live av samma kod som annars, så siffrorna skiljer sig lite mellan körningar.

### Huset vi visar
- **Huset:** en typisk svensk villa i 1,5 plan med källare och bergvärme. Det är illustrativt, inte ett verkligt hus.
- **Sensorer:** 11 sensornoder sitter där vattenskador i villor brukar börja. B2 på tvättstugans golv är den sensor som kan drivas live av Atech-kortet.

| ID | Var | System |
|---|---|---|
| B1 | Servisledningen och vattenmätaren | Kallvatten |
| **B2** | **Tvättstugans golv (live från Atech-kortet)** | Kallvatten |
| B3 | Under diskbänken (läckan i demot) | Kallvatten |
| B4 | Badrummet på övervåningen | Tappvarmvatten |
| B5 | Utekranen | Kallvatten |
| B6 | Radiatorkretsen | Värme |
| B7 | Golvvärmefördelaren i badrummet | Värme |
| B8 | Kollektorslangen till borrhålet | Bergvärme |
| B9 | Bottenledningen under källargolvet | Spillvatten |
| B10 | Stupröret | Dagvatten |
| B11 | Källarväggen och dräneringen | Dagvatten |

Varje nod är samma hårdvara som riggen: ett Atech-kort med mikrofon (ljud i röret), AHT20 (temperatur och fukt) och IMU (vibration).

### Steg för steg

**0 s: Återställning och inlärning**
- **Återställning:** allt nollställs, B3 (köket) väljs och kameran visar hela huset.
- **Text:** "Läckagevakten lär sig hur huset normalt låter och hur fuktigt det är vid varje rör."
- **Statuskortet** visar "Lär sig ditt hus" med en förloppsindikator.
- **Vad AI:n gör:** varje sensor samlar 30 mätvärden (ett var 0,5 s, alltså 15 s). Från dem räknar den ut sitt eget normalvärde och sitt normala brus för ljud, fukt, temperatur och vibration. Varje plats får alltså en egen baslinje. En tvättstuga är fuktigare än ett kök, och ett rör nära värmepumpen är bullrigare.
- **Varför:** en fast gräns ("larma över 60 % fukt") ger falsklarm i vissa rum och missar läckor i andra. Med en egen baslinje larmar varje sensor på det som är *ovanligt för just den platsen*.

**Cirka 15 s: Allt normalt**
- **Statuskortet:** blir grönt, "✓ Allt ser bra ut".
- **3D-vyn:** alla sensorer är gröna och vattnet flödar i rören (de rörliga prickarna).

**16 s: Läckan börjar**
- **Text:** "Natt. Slangen till diskmaskinen börjar läcka under diskbänken."
- **I koden:** en läcka startas på B3. Den växer mjukt (6 % närmare full läcka per halvsekund), som när en koppling släpper mer och mer.
- **Simulerade signaler:**
  - ljudnivån i röret stiger, upp till cirka 34 dB över normalt, med brus
  - luftfuktigheten vid sensorn stiger, upp till cirka 32 procentenheter
  - rörtemperaturen sjunker något
  - vibrationen ökar
- **Verkligt flöde:** läckan är 0,16 l/s, cirka 10 liter i minuten.

**Cirka 17–18 s: AI:n larmar**
- **Text (20 s):** "Mikrofonen hör läckan, fuktsensorn känner vattnet. Två oberoende signaler är överens."
- **Vad AI:n gör, varannan halvsekund:**
  1. För varje signal räknas en avvikelse ut (z-värde): hur många gånger det normala bruset det senaste värdet ligger från baslinjen.
  2. Avvikelserna vägs ihop med en logistisk funktion till en läckagerisk på 0–100 %. Ljud väger tyngst, sedan fukt, temperaturfall och vibration.
- **Status efter risk:**

  | Risk | Status |
  |---|---|
  | 30 % | Bevaka |
  | 60 % | Misstänkt läcka (räknas som upptäckt) |
  | 80 % | Läcka |

- **Det som syns:**
  - B3 blir röd och pulserar, och röret till B3 lyser rött.
  - Övriga rör tonas ner så att bara läckan syns.
  - **Lokalisering:** en röd markör på röret visar "Läcka här ±0,2 m · 2 m från B3". Osäkerheten krymper när risken stiger. I demot är positionen simulerad. I drift jämför man ljudet mellan två sensorer på samma rör (korskorrelation) och räknar ut var läckan ligger.
  - **Statuskortet:** blir rött, "Läcka under diskbänken", med "Upptäckt efter 2 s", "Läckte ut" och "Flöde".
  - **Mobilnotisen 1:** "Läcka under diskbänken. Vi bekräftar med en andra sensor och stänger vattnet automatiskt."
  - **Larmloggen:** får en rad med klockslag.
- **AI-uppskattat flöde:** AI:n räknar fram läckans storlek ur hur mycket ljudet ligger över det normala. Det visas i l/s och l/min och används för literberäkningen.

**Cirka 21 s: Vattnet stängs automatiskt**
- **Text (26 s):** "Vattenfelsbrytaren stänger vattnet automatiskt och ägaren får en notis."
- **Regeln, alla villkor samtidigt:**
  - Läcka (risk ≥ 80 %) i minst 2,5 s.
  - Systemet är kallvatten eller varmvatten.
  - **Både** ljud och fukt avviker mer än 3 gånger det normala bruset.
- **Varför regeln ser ut så:** kravet på två oberoende signaler skyddar mot falsklarm. En tappad kastrull ger ljud men ingen fukt. En blöt disktrasa ger fukt men inget ljud. Därför stänger systemet aldrig på bara en signal.
- **Vad som händer:**
  - Vattenfelsbrytaren (en motorventil direkt efter vattenmätaren) stänger.
  - Läckan upphör, flödesprickarna stannar och literräknaren slutar räkna.
  - **Statuskortet:** blir orange, "Läcka under diskbänken. Vattnet är avstängt." med klockslaget.
  - **Mobilnotisen 2:** "Vattnet är avstängt. Läckan stoppades efter 5 s. Ca 0,3 liter läckte ut."
- **Värme, avlopp och bergvärme stängs inte automatiskt.** De ger bara larm, eftersom en värmekrets inte ska tömmas och ett avlopp saknar ventil.
- **Atech-kortet:** när det är anslutet och läckan gäller live-sensorn B2 skickar dashboarden `valve_speed`, och sedan `valve_stop`, till kortet. Då vrider DC-motorn klämventilen och slangen stängs på riktigt. Se del 2.

**34 s: Resultatet**
- **Text:** "Några liter i stället för en vattenskada. Rapporten är klar för försäkringsbolaget."
- **Kameran** går tillbaka till hela huset.
- **Statuskortet** visar en checklista:
  1. Torka upp.
  2. Öppna inte vattnet innan läckan är lagad.
  3. Ring VVS.
  4. Spara rapporten.
- **Knappar:** Händelserapport, Ring VVS-firma, Kvittera.
- **Vattenbesparingskortet:**
  - **Förlorat vatten:** cirka 0,3 liter.
  - **Utan sensorer (60 dygn):** cirka 330 000–400 000 liter. Det är det uppskattade flödet gånger 60 dygn, den tid en dold läcka antas rinna innan någon märker den.
  - **Sparat:** skillnaden.
- **Årsprognosen** överst: cirka 130 000 liter per villa och år, cirka 6 500 kr i vatten och avlopp. Siffran kommer från 0,5 dolda läckor per år × 0,05 l/s × (60 dygn − 6 min). Antagandena syns och kan ändras under "Ändra antaganden". Med 200 000 villor (10 % av Sveriges cirka 2 miljoner småhus) blir det nationella talet.

**44 s: Slut**
- Textrutan försvinner. Allt ligger kvar så att man kan klicka runt och förklara.

### Saker att visa efter demot (klicka själv)
- **Händelserapport:** öppnar utskrift och PDF. Rapporten innehåller:
  - tider (start, upptäckt, avstängning)
  - plats, system, rör och komponent
  - flöde och liter
  - sensorvärden och avvikelser
  - sannolik orsak

  Den är underlag till försäkringsbolag och VVS-firma.
- **Växla till "VVS-tekniker"** i headern. Då visas:
  - **Rör:** "PEX 16 i rör-i-rör, Cu 12 till blandare"
  - **Komponent:** "Diskmaskinsventil och blandarslangar"
  - **Uppskattat läckflöde** i l/min
  - **Staplar** för hur många gånger det normala bruset varje signal avviker (larmgräns 3)
  - **Sannolik orsak** med signalbild, t.ex. "ljud och fukt samtidigt: aktivt läckage" eller "fukt utan ljud: droppläckage eller kondens"
  - **Checklistan för VVS:** kontrollera komponenten, tryckprova, kvittera

  Sensortabell, rådata och AI-beskrivning visas också.
- **Klicka på en sensor:** kameran flyger dit. **⟲ Hela huset** går tillbaka.
- **Genomskärning:** visar huset rakt från sidan.
- **Principschema** (nere till höger): samma system som ett VVS-schema. Kallvatten in, mätare, vattenfelsbrytare, förbrukare, bergvärmepump med beredare, värme, borrhål, spill och dag.
- **Nattflödesanalys** (kortet "Nattflödesanalys"):
  - **Vad den visar:** vattenmätarens flöde under ett simulerat dygn, en halvtimme per halvsekund.
  - **Varför:** mitt i natten ska flödet vara nära noll.
  - **Hur du visar den:** tryck **Simulera dold läcka**, ett rinnande WC på 0,03 l/s. Ingen sensor sitter där, men efter nästa natt (02–04) larmar analysen "Förhöjt nattflöde", plus hur många liter per dygn det motsvarar. Det är så VA-bolag letar läckor, och det fångar det sensorerna missar.
- **Simulera läcka** på andra sensorer:
  - B6 (radiator) och B9 (avlopp) visar att de bara larmar och aldrig stänger.
  - B8 (bergvärme) visar köldbärare i mark.

### Vad som är äkta och vad som är simulerat (säg det ärligt)
| Del | Äkta eller simulerat |
|---|---|
| AI-modellen (baslinje, avvikelser, risk, flödesuppskattning, ventilregler, nattflödesanalys) | Äkta kod som körs live |
| B2 med Atech-kortet anslutet | Äkta sensordata från mikrofon, AHT20 och IMU |
| Övriga 10 sensorer | Simulerade, med samma modell och samma hårdvara i drift |
| Ventilen (riggen) | Äkta motor som klämmer en äkta slang |
| Läckans position på röret | Simulerad (i drift: korskorrelation mellan två sensorer) |
| Huset, rören och dimensionerna | Illustrativa, typisk svensk villa |
| Besparingssiffrorna | Antaganden, synliga och ändringsbara |

---

## Del 2. Live-demon med riggen (Atech-kortet)

Det här är det som gör projektet till *Physical AI*: verklig input till AI:n och sedan en verklig åtgärd.

### Förberedelse (5 min innan juryn kommer)
1. Flasha `firmware/lacksensor` (`atech upload lacksensor`). Moduler:
   - mikrofon port 1–2
   - AHT20 port 3
   - IMU port 4
   - **DC-motor med klämventil port 6**
   - LED-grid 7, skärm 9–10, högtalare 13–14
2. Stäng `atech monitor`. Öppna `villa.html` och klicka **Anslut Atech-kort**. Chippet ska visa "Atech-kort: live på B2".
3. Klicka på **B2** i tabellen eller 3D-vyn. Låt den lära sig i 15 s med vattnet rinnande och tätt.
4. Kontrollera att ventilen är **öppen**. Ha en droppskål och papper framme.

### Förloppet
1. **Vattnet rinner** genom slangen och ventilen. B2 är grön.
2. **Läckan öppnas:** skruva ut M3-skruven i läckkopplingen ett varv. Det väser och droppar på AHT20 och mikrofonen.
3. **Kortet skickar mätvärden** var 250 ms (ljud) och var 2 s (fukt och temperatur), som JSON via USB. Dashboarden ersätter B2:s simulerade värden med de riktiga.
4. **Risken stiger.** När B2 byter status skickar dashboarden `neopixel_fill`, och LED-gridet blir gult och sedan rött. Vid Läcka spelar högtalaren en larmsignal.
5. **När ljud och fukt båda ligger över 3 gånger normalt brus** skickar dashboarden `valve_speed` och sedan `valve_stop`. Motorn vrider kammen ett halvt varv, kolven klämmer ihop silikonslangen och **det slutar droppa**.
6. **Dashboarden** visar "Vattnet är avstängt", notisen, och literräknaren stannar.
7. **Återställ:** klicka **Öppna ventil** (motorn backar) och skruva i skruven.

### Om något strular
- **Fukten stiger för långsamt:** använd ljummet vatten och håll AHT20 närmare läckan. Fukt reagerar på 2–10 s.
- **Ingen avstängning:** fuktsignalen är inte över 3. Visa i VVS-läget (staplarna) att systemet väntar på den andra signalen, och förklara att det är meningen. Stäng sedan med **Stäng ventil**.
- **Kortet tappar kontakten:** kör **▶ Spela upp demo**. Samma story, helt simulerad.
- **Ventilen kärvar:** stäng slangen för hand och säg att motorn gör det i produkten.

---

## Del 3. Manus

### För juryn vid bordet (cirka 6 min)

| Tid | Gör | Säg |
|---|---|---|
| 0:00 | Villasidan, grönt, Husägare-läge | "Nästan var femte liter dricksvatten försvinner på vägen. Svenskt Vatten mätte 19 procent 2023 och 17 procent 2024. Dessutom besiktigade försäkringsbolagen nästan 38 000 vattenskador i fjol, och de flesta börjar som en liten läcka ingen ser." (källor: `docs/kallor.md`) |
| 0:30 | Peka på riggen | "Det här är en nod. Ett Atech-kort med mikrofon, fukt- och temperatursensor och rörelsesensor, fast på ett rör. Motorn här är vår vattenfelsbrytare." |
| 1:00 | Peka på statuskortet och B2 | "Varje sensor lär sig först sitt eget normalläge, för en tvättstuga låter och luktar inte som ett kök." |
| 1:30 | **Skruva upp läckan** | "Nu börjar det läcka." |
| 1:45 | Risken stiger, LED rött | "AI:n hör läckan och känner fukten. Den larmar inte på en signal, utan väntar tills båda är överens, så vi inte stänger vattnet för att någon tappar en kastrull." |
| 2:15 | **Motorn stänger**, det slutar droppa | "Vattnet stängs automatiskt. Ägaren får en notis. Någon deciliter i stället för en vattenskada." |
| 2:45 | Visa Vattenbesparing | "Utan sensorer rinner en sådan läcka i veckor. Här ser ni liter och kronor, och antagandena står öppet." |
| 3:15 | Klicka **Händelserapport** | "Rapporten går direkt till försäkringsbolaget: när, var, hur mycket och trolig orsak." |
| 3:45 | Växla till **VVS-tekniker** | "Rörmokaren ser rör och dimension, komponent och trolig orsak innan hen åker dit. Hen vet vad som ska med i bilen." |
| 4:15 | Nattflöde, **Simulera dold läcka** | "Det sensorerna missar tar mätaren: ett rinnande WC syns som förhöjt flöde mitt i natten." |
| 4:45 | Byt till **← Campus** | "Samma system skalar från en villa till ett helt campus, som LTH, med fjärrvärme, kyla och sprinkler. Där föreslår systemet avstängning och driften bekräftar." |
| 5:15 | Avslut | "Hårdvara för några hundralappar per nod, en abonnemangstjänst, och kunderna är husägare, försäkringsbolag och fastighetsägare. Frågor?" |

### Voiceover till demovideon (45–60 s)
Filma riggen och skärmen samtidigt, eller kör **▶ Spela upp demo** och spela in skärmen. Manuset följer demots textrutor.

> **[Riggen, vatten rinner]** Nästan var femte liter dricksvatten i Sverige försvinner innan den når kranen, enligt Svenskt Vatten. Och de flesta vattenskador börjar som en liten läcka som ingen ser.
>
> **[Dashboarden, "Lär sig ditt hus"]** Läckagevakten sätter billiga sensorer vid rören. Varje sensor lär sig hur just den platsen normalt låter och hur fuktig den är.
>
> **[Skruven skruvas upp, det droppar]** Här börjar det läcka.
>
> **[Risken stiger, LED rött]** AI:n hör läckan i röret och känner fukten. När båda signalerna är överens…
>
> **[Motorn klämmer slangen, droppet slutar]** …stänger den vattnet automatiskt. Ägaren får en notis.
>
> **[Statuskort och Vattenbesparing]** Några deciliter i stället för tusentals liter och en vattenskada. Rapporten är klar för försäkringsbolaget, och rörmokaren vet redan vad som är fel.
>
> **[Hela huset, sedan campus]** Från en villa till ett helt campus. Läckagevakten: Physical AI som stänger läckan innan den blir en skada.

### Kontrollista innan filmning och jury
- [ ] Kortet flashat. `atech check` visar alla moduler.
- [ ] Ventilen kalibrerad (`VALVE_MS` i `dashboard/villa.html` och `index.html`).
- [ ] Vatten i hinken, papper och droppskål framme.
- [ ] `villa.html` öppen i Chrome, helskärm (Cmd+Ctrl+F), zoom 100 %.
- [ ] Reserv: `villa.html#demo` i en annan flik.
- [ ] Husägare-läge valt när ni börjar.
