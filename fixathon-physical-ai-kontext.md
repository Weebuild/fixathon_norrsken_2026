# Fixathon Skåne: Physical AI (Atech-spåret) – projektkontext

Läckagevakt för ledningsnät: Atech-noder lyssnar, känner fukt, temperatur och vibration
vid rör, och en AI-modell i dashboarden larmar innan en läcka blir en vattenskada.
Allt hårdvarunära görs med **Atech SDK och Atech-modulerna**. Vi skriver ingen egen
mikrokontrollerkod utanför Atechs `project.yaml`.

## Projektet
- **Problem:** läckor i fjärrvärme, kyla, vatten, sprinkler och avlopp upptäcks ofta först när skadan
  redan syns. Exempel i demon: LTH-campus och Studiecentrum.
- **Lösning:** billiga sensornoder byggda på Atech-kittet sitter vid ledningar och i undercentraler.
  Varje nod mäter ljudnivå (mikrofon), temperatur och luftfuktighet (AHT20) och vibration (IMU).
- **AI:** varje sensor kalibrerar sin egen baslinje (ca 15 s) och räknar avvikelser (z-värden) för ljud,
  fukt, temperaturfall och vibration. De vägs ihop till en läckagerisk 0–100 med en logistisk funktion.
- **Prototyp:** `dashboard/index.html` (3D-vy över campus och Studiecentrum). En nod är live från
  Atech-kortet via USB, övriga noder simuleras. Ledningsdragningen är illustrativ, inte verkliga ritningar.

## Team och roller
| Vem | Roll | Äger i repot |
|---|---|---|
| Riwan | Firmware (Atech) | `firmware/lacksensor/` |
| Elias | Firmware (Atech) | `firmware/lacksensor/` |
| Armin | Software | `dashboard/`, integration, inlämning |
| Martin | Software | `dashboard/index.html` (3D-dashboard, AI-modell) |

Kontraktet mellan firmware och software (vilka events kortet skickar och hur dashboarden läser dem)
står i [docs/integrationsguide.md](docs/integrationsguide.md). Ändra inte event-namn utan att uppdatera den.

## Repot
```
dashboard/index.html        3D-dashboard, AI-modell, Web Serial mot kortet
firmware/lacksensor/        Atech-projekt: project.yaml (moduler + loop)
docs/integrationsguide.md   guide för firmware och software, dataformat
```

Köra dashboarden: `cd dashboard && python3 -m http.server 8000`, öppna http://localhost:8000 i
**Chrome eller Edge** (Web Serial), klicka "Anslut Atech-kort". Demogenvägar: `#view=building`,
`#leak=B9` (startar en läcka på B9 efter kalibreringen).

## Eventet
- **När/var:** lördag 12 december 2026, 10:00–20:00, X-Lab, LU Innovation, Kommunikationsvägen 5, Lund. Del av Norrskens Fixathon.
- **Lag:** 4 personer. Utmaning: Physical AI. Spår: **Track 1, Atech** (hårdvara).
- **Schema:** 10:30 kickoff · **11:00 bygget startar** · ~12:30 lunch · **17:45 bygget stoppar, inlämning senast då** ·
  17:45–18:30 juryn går runt (ca 6 min per lag) · 18:30 topp 3 · 18:45 pitch 4 min + 4 min frågor · 19:30 vinnare.
- **Priser:** 10 000 kr från LU Innovation. Topp 3 skickas till Norrskens jury i Stockholm, som **bara ser inlämningen**.
- Länkar: challengesidan https://historical-camelotia-36c.notion.site/Physical-AI-e8fc1b7f0d0e832ba90e81173aa889c9 · översikt https://historical-camelotia-36c.notion.site/The-Fixathon-Challenges-f22c1b7f0d0e82ebad2381587addde8f

## Inlämning (en person fyller i formuläret, senast 17:45, vi siktar på 17:30)
1. **Google Slides:** problem, lösning, hur AI används, impact, team.
2. **Demovideo 45–60 sek** med voiceover. Filma **hårdvaran i action** (t.ex. fukt/ljud vid ett rör → larm i dashboarden).
3. **Länk till prototypen:** GitHub-repot och/eller en live-sida med dashboarden.
4. Valfritt: lagfoto och bilder.
- Alla länkar "anyone with the link can view". Ha en fungerande demo vid bordet 17:45.

## Bedömning
- **A. Problem:** specifikt, verkligt, vem drabbas, varför är det inte löst?
- **B. Lösning och AI:** är AI central? Vilka data, trovärdiga? Är prototypen ett övertygande första steg?
- **C. Impact:** vem gynnas, marknad, finansiering, kan det växa?
- **Atech-spåret:** fungerande fysisk prototyp som reagerar på verklig input. Bonus för utbildning och för
  **letter of intent** (t.ex. från fastighetsförvaltare, Akademiska Hus eller Lunds Energi).

## Hårdvara: Atech Big Kit
- 14-port moderkort, Screen (`st7735_tft`, 160x80), Knob (`rotary_encoder`), Speaker, Microphone, 4x DC Motor,
  3x LED Grid (`neopixel` 3x3), 3x Button, Distance Sensor (`distance_sensor`), Orientation Sensor (`icm40608`, IMU),
  Temp & Humidity (`aht20`), 2x USB-C.
- **Finns inte:** kamera, CO2-sensor, jordfuktsensor, Big Screen.
- **Portar:** modulportar 1–7, 9–11, 13–14 (8 = USB-C, 12 = reset). Skärm, ratt, högtalare och mikrofon tar två
  angränsande portar (1–2, 2–3, 3–4, 4–5, 5–6, 9–10, 10–11, 13–14).

## Atech: kommunikation
- Kortet pratar JSON över USB, 115200 baud, en rad per meddelande:
  - event från kortet: `{"type":"event","payload":{"event_type":"sensor","key":"aht20_humidity","value":45.1}}`
  - action till kortet: `{"action":"neopixel_fill","value":"{\"r\":255,\"g\":0,\"b\":0}"}`, kortet svarar med `{"type":"ack",...}`
- Mikrofonen skickar bara ljudnivå (`microphone_level`, RMS 0–32767 var 250 ms).
- Kabel: USB-C **datakabel**, direkt i datorn. Bara ett program åt gången kan ha porten (stäng `atech monitor` innan dashboarden ansluter).
- Webbeditorn https://atech.dev/editor (Chrome/Edge) är reserv. Docs: https://atech.dev/docs. MCP: `https://atech.dev/mcp`.

## Atech SDK (Mac)
Testad: `atech 1.0.0a16` (senaste på PyPI 12 dec). Kräver Python 3.10+.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -U pip atech
cd firmware
atech view lacksensor          # 3D-bild av kortet, jämför med verkligheten
atech validate lacksensor
atech build lacksensor         # första bygget laddar ner kompilatorn, ca 2,4 GB: gör det på bra wifi
atech upload lacksensor        # flashar via USB
atech check                    # vilka moduler svarar
atech monitor                  # strömmar events
atech send neopixel_fill r=255 g=0 b=0
atech free-port                # om porten är upptagen
```
`atech guide` är manualen (finns även som `firmware/lacksensor/CLAUDE.md`). `atech info <modul>` visar events, actions och C++-API.

## Tidsplan (resten av dagen)
- Nu–15:00: firmware levererar riktiga events, software kopplar in dem i dashboarden
- 15:00 funktionsstopp, testa vid ett riktigt rör/vattenkran och filma
- 16:00–17:00 putsa, video
- 17:00–17:30 slides och **lämna in 17:30**
- 17:45 demo för juryn

## Tips
- Öppna videon med problemet och en riktig siffra (kostnad för vattenskador), visa sedan noden.
- Ha reservdemo: dashboarden fungerar utan kort (simulering + "Simulera läcka").
- Inga stora fixar de sista minuterna.
