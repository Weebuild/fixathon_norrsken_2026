# Läckagevakten: allt om projektet (Fixathon Lund 2026, Physical AI / Atech)

Den här filen sammanfattar allt vi byggt fram till 12 december, cirka 15:40. Börja här. Detaljer finns i
[docs/integrationsguide.md](docs/integrationsguide.md) (dataformat), [docs/demo.md](docs/demo.md) (villa-demot och manus)
och [fixathon-physical-ai-kontext.md](fixathon-physical-ai-kontext.md) (eventet, schema, bedömning, inlämning).

## 1. Idén
Läckor i vatten, värme, kyla, sprinkler och avlopp upptäcks ofta först när skadan redan syns. Vi sätter
billiga Atech-noder på rören. De lyssnar på röret, mäter fukt och temperatur, och en AI avgör om ljudet är en
riktig händelse i röret eller bara brus från rummet. När en nod hör något larmar alla noder på samma rörsystem.

Demon:
- **Två Atech-kort sitter på "samma rör".** Man knackar på en aluminiumburk som hålls mot kort A:s mikrofon.
- **Kort A** känner igen knacket med en AI-modell som körs på kortet och larmar.
- **Dashboarden** skickar larmet till kort B, som lyser lila och visar `PIPE! FROM A`.
- **Dashboarden** visar larmet i 3D (LTH-campus och Studiecentrum, eller villan), tillsammans med vilket kort som var närmast.
- **Fingerknäpp, prat och rumsljud** ger inget larm.

## 2. Team och roller
| Vem | Roll | Äger |
|---|---|---|
| Riwan | Firmware | `firmware/` |
| Elias | Firmware | `firmware/`, `main.cpp` (originalet från Atechs webbeditor) |
| Armin | Software | `dashboard/`, integration, inlämning |
| Martin | Software | `dashboard/` (3D, villa, AI-modell i dashboarden), `dashboard-react/` |

Vi använder bara Atech-kittet och Atech SDK, ingen ESP eller annan egen mikrokontroller.

## 3. Hårdvara och portar
Båda korten är kopplade likadant (14-portskortet: 1–6 vänster, 7 mitten, 9–14 höger, 8 = USB-C, 12 = reset):

| Modul | Port | Instans |
|---|---|---|
| Skärm `st7735_tft` (160x80) | 2–3 | `st7735_tft` |
| LED-grid `neopixel` 3x3 | 7 | `neopixel_grid` |
| Mikrofon | 9–10 | `microphone` |
| Knapp | 13 | `button_module` |
| Temp och fukt `aht20` | 14 | `aht20` |

USB på Armins Mac: kort A = `/dev/cu.usbmodem101`, kort B = `/dev/cu.usbmodem1101`. Bara ett program åt gången
kan ha en port, så stäng dashboarden innan ni flashar, spelar in eller kör `atech monitor`.

## 4. Repot
```
PROJEKT.md                      den här filen
fixathon-physical-ai-kontext.md eventet, schema, bedömning, inlämning, Atech-kommandon
main.cpp                        Elias original från webbeditorn (kan inte flashas med SDK:t, bara referens)
firmware/lackdetektor/          DEN FIRMWARE SOM KÖRS på båda korten (Atech SDK)
  project.yaml                  moduler, portar och all kod (globals/setup/loop)
  record_ui.py                  inspelnings-UI för AI-träningen (localhost:8765)
  train.py                      tränar AI:n och skriver ut C-vikterna
  data/inspelning_*.csv         inspelad träningsdata
firmware/lacksensor/            tidig startmall (används inte i demon)
dashboard/index.html            3D-dashboard: campus + Studiecentrum, två kort via Web Serial
dashboard/villa.html            samma tvåkortssystem i en villa (demot i docs/demo.md)
dashboard/inspelning.html       reservsida för inspelning i webbläsaren (record_ui.py är den vi använder)
dashboard-react/                Martins React-version av dashboarden (npm run dev)
docs/integrationsguide.md       kontraktet kort ↔ dashboard
docs/demo.md                    demot steg för steg och manus för jury och video
```

## 5. Firmwaren (`firmware/lackdetektor/project.yaml`)
Samma firmware på båda korten. Den bygger på Elias `main.cpp` och är portad till Atech SDK.

### Så avgör kortet att någon knackar på burken
1. **Kalibrering.** Vid start och med kommandot `calibrate` lyssnar kortet i 2 s och lär sig bakgrundsljudet (`flow_level`).
   Bakgrunden fortsätter sedan att läras in långsamt, men bara när det är tyst, så den inte kryper upp under knackningar.
2. **Kandidat.** Varje ljudblock (ca 32 ms) som är högre än `flow_level × factor + margin` blir en kandidat.
   Standard: factor 2, margin 40.
3. **Fingeravtryck.** För varje kandidat räknar kortet ut energin i 8 frekvensband
   (62–125, 125–250, 250–375, 375–625, 625–1000, 1000–1625, 1625–2625, 2625–8000 Hz).
   Det räknar också ut bas/diskant-kvot, skärpa och nivå.
4. **AI.** En logistisk regression med 12 vikter (från `train.py`) ger sannolikheten `ai` för "burkknack".
5. **Larm.** Larm går om `ai > aiprob` (standard 0,5) i `hits` block i rad (standard 2).
   Då visar kortet `TAP` på skärmen och LED-griden blinkar, och kortet skickar `tap_detected`.

Burkknack går in i mikrofonen som kontaktvibration med mest energi under 250 Hz. Fingerknäpp och prat är luftljud med
mer diskant, och det är skillnaden AI:n har lärt sig.

### Rader som kortet skickar (JSON, en per rad, 115200 baud)
| Typ | När | Innehåll |
|---|---|---|
| `tube_sound` | var 100 ms | `level, chunk, high, ratio, ai, sharpness, flow_level, threshold, detected` |
| `tap_detected` | vid larm | `kind, level, flow_level, threshold, sharpness, ratio, ai, count` |
| `tap_ended` | när ljudet tystnar | `duration_ms` |
| `features` | per kandidatblock + vart 16:e block | `level, chunk, high, ratio, sharpness, flow_level, ai, b[8]` |
| `calibration` | start/klar | `state`, `flow_level`, `threshold` |
| `settings` | efter ändring | `factor, margin, aiprob, hits, flash_ms` |
| `button` | knapptryck | `pressed` |
| `peer_alert` | när ett annat kort larmat | `from` |
| `event` (Atech-standard) | var 2 s | `aht20_temperature`, `aht20_humidity` |

### Kommandon till kortet (`{"action":"...","value":"..."}`, eller `atech send ...`)
| Kommando | Värde | Effekt |
|---|---|---|
| `calibrate` | – | lär om bakgrundsljudet |
| `sensitivity` | 1,2–30 | `factor`; lägre = känsligare |
| `margin` | 0–20000 | fast tillägg till gränsen; lägre = känsligare |
| `aiprob` | 0–1 | AI-gräns; högre = färre falsklarm, fler missade knack |
| `hits` | 1–10 | antal block i rad; 1 = känsligare men fler knäpp slinker igenom |
| `flash` | 50–10000 ms | hur länge LED:arna lyser vid larm |
| `stream` | on/off | `tube_sound`/`features` på eller av |
| `reset_count` | – | nollställer räknarna |
| `settings` | – | skriver ut inställningarna |
| `peer_alert` | kortnamn, t.ex. `A` | lila LED:ar och `PIPE! FROM A` på skärmen |

## 6. AI:n: inspelning, träning och resultat
### Spela in
```bash
cd firmware/lackdetektor
python record_ui.py /dev/cu.usbmodem1101     # dashboarden stängd
# öppna http://localhost:8765
```
Välj en etikett och spela in cirka 30 s, och ta nästa. Etiketterna är: `burk`, `burk_prat`, `knapp`, `bord`,
`rorelse`, `prat`, `rum` och `tyst`. Varje körning sparas som en egen CSV, `data/inspelning_<datum-tid>.csv`.
Det som sparas är ljudets fingeravtryck (kolumnerna `t,label,level,chunk,high,ratio,sharpness,flow_level,b0..b7`),
inte själva ljudet.

Datan vi tränade på är `data/inspelning_20261212_152227.csv`, cirka 2 260 block:
- burk: 432
- burk_prat: 399
- prat: 514
- rum: 392
- bord: 274
- knapp: 126
- tyst: 61
- rorelse: 59

### Träna
```bash
pip install numpy scikit-learn
python train.py
```
Skriptet använder bara block över kandidatgränsen och korsvaliderar på sammanhängande tidsbitar, så att testet
inte består av grannblock till träningen. `burk_prat` används bara som test. Sist skriver skriptet ut `aiW[12]` och `aiB`,
som klistras in i `project.yaml`.

### Resultat (på tidsbitar modellen inte tränats på)
| Ljud | Larm |
|---|---|
| Burkknack | 104 av 127 knack (82 %) |
| Fingerknäpp | 0 av 63 |
| Prat | 1 av 71 |
| Rumsljud | 0 av 57 |
| Bordsknack | 7 av 110 (6 %) |
| Burk + prat (bara test) | 75 % av blocken känns igen som burk |

Träffsäkerheten per block är 95 %. På kortet ger rumsljud `ai` 0,00, vilket stämmer exakt med samma uträkning
i Python. Med `hits 1` larmar fler knack, men 16 av 63 fingerknäpp slinker då igenom.

## 7. Tvåkortssystemet i dashboarden
`dashboard/index.html` och `dashboard/villa.html` har samma tvåkortsdel:
- **Anslut:** två knappar, "Anslut kort A" och "Anslut kort B" (Web Serial, Chrome/Edge/Brave). Kort A är live-nod S2/B2 och kort B är S3/B3. Varje kort har en egen panel och en egen kommandokö.
- **Larm:** när ett kort skickar `tap_detected` skickar dashboarden `peer_alert` till de andra korten (`relayToPeers`). Kort som själva hörde ljudet inom 1 s hoppas över.
- **Reserv:** om kortet inte bekräftar `peer_alert` inom 700 ms skickar dashboarden `calibrate` som reserv, så att något ändå syns.
- **Närmast:** hör båda korten samma ljud jämför dashboarden nivåerna och visar vilket kort som var närmast (`scheduleLocate`).
- **LED:ar:** dashboarden skriver inte över kortets egna LED:ar när firmwaren styr dem.
- **Panelerna:** varje panel visar nivå, gräns, bas/diskant-kvot och fukt/temperatur, och har ett känslighetsreglage (1–30, standard 6). Det finns ett demoläge per kort om inget kort är inkopplat.

Köra:
```bash
cd dashboard && python3 -m http.server 8000
# http://localhost:8000 (campus) eller http://localhost:8000/villa.html (villa)
```
React-versionen: `cd dashboard-react && npm install && npm run dev` (http://localhost:5173).

## 8. Flasha korten
Atech SDK (`pip install atech`, testat med 1.0.0a16, Python 3.10+):
```bash
python3 -m venv .venv && source .venv/bin/activate && pip install atech
cd firmware
atech validate lackdetektor
atech build lackdetektor                                   # första bygget laddar ner ca 2,4 GB
atech upload lackdetektor --port /dev/cu.usbmodem101       # kort A
atech upload lackdetektor --port /dev/cu.usbmodem1101      # kort B
atech check                                                # alla moduler OK?
atech send peer_alert A                                    # test: andra kortet ska lysa lila
```
Obs 12 dec: `~/fixathon` med `.venv` och atech försvann från Macen runt 14:15. AI-firmwaren byggdes och flashades därför
med PlatformIO direkt på den kod som atech genererar. Ändrar ni `project.yaml` igen behöver atech installeras på nytt
med kommandona ovan. Båda korten kör nu AI-firmwaren.

## 9. Demo-checklista
1. Koppla in båda korten. Stäng `record_ui.py` och `atech monitor`.
2. Öppna `dashboard/index.html` eller `villa.html` via `http.server` i Chrome och anslut A och B.
3. Håll burken mot kort A:s mikrofon och knacka. A blinkar, B lyser lila och dashboarden larmar.
4. Knäpp med fingrarna och prata bredvid. Inget larm ska gå, och det är poängen med AI:n.
5. Larmar det för lite, skicka `hits 1` eller `aiprob 0.4`. Larmar det för mycket, skicka `aiprob 0.7`.
6. Reserv: demoläget i dashboarden fungerar utan kort.

## 10. Historik (PR:er)
1. Md-filerna omskrivna för Atech och roller.
2. Dashboarden uppdateras kontinuerligt och reagerar på alla sensorer.
3. Två kort via två USB-kablar, `peer_alert` mellan korten.
4. Reserv för `peer_alert`, `firmware/lackdetektor` (main.cpp portad till SDK:t), Martins demo-rigg ihopslagen.
5. Villa-sidan får samma tvåkortssystem.
6. Kontaktläget (bara lågfrekvent vibration), känslighetsjustering, inspelnings-UI och AI-modellen på kortet.
