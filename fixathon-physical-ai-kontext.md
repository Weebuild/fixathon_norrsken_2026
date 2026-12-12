# Fixathon Skåne: Physical AI (Atech-spåret) – kontext för nytt projekt

Sammanfattning av förarbetet, så att ett nytt projekt kan ta vid direkt.
**SFI-uttalscoachen är struken.** Ny idé ska väljas.

## Eventet
- **När/var:** lördag 12 december 2026, 10:00–20:00, X-Lab, LU Innovation, Kommunikationsvägen 5, Lund. Del av Norrskens Fixathon.
- **Lag:** 4 personer. Utmaning: Physical AI. Spår: **Track 1, Atech** (hårdvara).
- **Schema:**
  - 10:00 dörrar öppnar, 10:30 kickoff
  - **11:00 bygget startar**
  - ~12:30 lunch (LU Innovation pratar finansiering)
  - **17:45 bygget stoppar, inlämning senast då**
  - 17:45–18:30 juryn går runt, **ca 6 min per lag** vid bordet
  - 18:30 topp 3 väljs, 18:45 pitch: 4 min + 4 min frågor
  - 19:30 vinnare
- Effektiv byggtid: ca 6 timmar.
- **Priser:** 10 000 kr från LU Innovation till vinnaren (för att fortsätta validera problemet). Topp 3 skickas till Norrskens jury i Stockholm, som väljer lag till finalen. **Stockholmsjuryn ser bara inlämningen.**
- Varje lag får Lovable-krediter på plats. NVIDIA-verktyg är gratis.
- Länkar: challengesidan https://historical-camelotia-36c.notion.site/Physical-AI-e8fc1b7f0d0e832ba90e81173aa889c9 · översikt https://historical-camelotia-36c.notion.site/The-Fixathon-Challenges-f22c1b7f0d0e82ebad2381587addde8f

## Inlämning (en person fyller i formuläret före 17:45)
1. **Google Slides:** problem, lösning, hur AI används, impact, team. Topp 3 pitchar med den.
2. **Demovideo 45–60 sek** med voiceover. Atech-lag ska **filma hårdvaran i action**.
3. **Länk till prototypen:** live-sida (t.ex. Lovable) och/eller GitHub-repo.
4. Valfritt: lagfoto och bilder.
- Alla länkar ska vara "anyone with the link can view".
- Ha en fungerande demo vid bordet 17:45.

## Bedömning
**Allmänna kriterier**
- **A. Problem:** specifikt, verkligt, tydligt definierat? Förstår laget varför det inte är löst och vem det drabbar?
- **B. Lösning och AI:** rätt lösning? Är AI central eller bara buzzword? Vilka data och källor, och är de trovärdiga? Är prototypen ett övertygande första steg?
- **C. Impact och väg framåt:** vem gynnas och hur mycket? Genomförbart, tydlig marknad och finansiering? Kan det växa efter Fixathon?

**Atech-spåret specifikt**
- Bygg en fungerande fysisk prototyp som reagerar på verklig input och löser ett verkligt problem (säkrare, friskare, mer inkluderande eller hållbart).
- Ska vara redo att sättas framför de människor den är till för.
- **Bonus:** projekt inom **utbildning** (Atechs fokus).
- **Bonus:** **letter of intent** från personer/organisation som drabbas och säger att de skulle använda lösningen och varför.
- Föreslagna områden: utbildning, hälsa, tillgänglighet, hållbarhet, säkerhet, Physical AI Safety, vardagsproblem.
- Exemplen på sidan (frysvarnare, CO2-mätare, medicinpåminnare, hinderavkännare för synskadade) blir troligen vanliga hos andra lag.

## Hårdvara: Atech Big Kit
- 14-port motherboard (ESP32-S3), Screen (färgdisplay 160x80, `st7735_tft`), Knob (`rotary_encoder`), Speaker, Microphone, 4x DC Motor, 3x LED Grid (`neopixel` 3x3), 3x Button, Distance Sensor (`distance_sensor`, VL53L5CX 8x8 ToF), Orientation Sensor (`icm40608`, 6-axlig IMU), Temp & Humidity (`aht20`), 2x USB-C.
- **Finns inte i kitet:** kamera, CO2-sensor, jordfuktsensor, Big Screen.
- **Portar:** modulportar 1–7, 9–11, 13–14 (8 = USB-C, 12 = reset). Skärm, ratt, högtalare och mikrofon tar **två** angränsande portar (1–2, 2–3, 3–4, 4–5, 5–6, 9–10, 10–11, 13–14). Allt får inte plats samtidigt.

## Tekniska fynd
- **Mikrofonen skickar bara ljudnivå** som standard (`microphone_level`, RMS 0–32767 var 250 ms). Rått ljud kräver egen firmware-kod (`getSamples`, `onAudio`, inspelning upp till ca 3 s). Kör taligenkänning på laptopens mikrofon.
- **Högtalaren kan spela tal från laptopen:** action `speaker_play_pcm` tar base64 16-bit mono PCM 16 kHz i bitar (max ca 3000 base64-tecken per action). Även `speaker_play_rtttl`, `speaker_set_volume`, `speaker_stop`.
- **Kommunikation:** kortet pratar JSON. Events från kortet (`event_type`, `key`, `value`), actions till kortet (`action`, `value`).
  - USB: 115200 baud, ett JSON-objekt per rad.
  - WiFi: `wss://gateway.atech.dev/ws/live/<project id>`.
- **WiFi:** kortet kan bara gå på 2,4 GHz med vanligt lösenord, alltså inte eduroam. Använd **iPhone-hotspot med "Maximize Compatibility"** påslaget. Android-hotspot fungerar inte.
- **Kabel:** USB-C **datakabel**, direkt i datorn (ingen hubb). Laddkablar fungerar inte.
- Webbeditorn https://atech.dev/editor kräver bara Chrome/Edge (Web Serial). Bra reserv.
- Atech MCP-connector för Claude: `https://atech.dev/mcp`.
- Docs: https://atech.dev/docs

## Setup på Mac (Atech SDK)
SDK testad: `atech 1.0.0a16`. Kräver Python 3.10+ (annars `brew install python@3.12`).

```bash
mkdir -p ~/fixathon && cd ~/fixathon
python3 -m venv .venv && source .venv/bin/activate
pip install -U pip atech
atech --version
atech new <projektnamn> --board 14port
# redigera <projektnamn>/project.yaml med modulerna ni använder
atech validate <projektnamn>
atech build <projektnamn>      # första gången laddas ESP32-kompilatorn ner, ca 2,4 GB
```

Med kortet inkopplat:
```bash
atech ports                    # hittar kortet (/dev/cu.usbmodem...)
atech upload <projektnamn>     # flashar
atech check <projektnamn>      # vilka moduler svarar
atech monitor <projektnamn>    # strömmar events
atech send <key> <value>       # skicka action
atech free-port                # om porten är upptagen
```

Övrigt: `atech guide` (manual för kodagenter, läs först), `atech list-modules`, `atech info <modul>`, `atech describe`, `atech view` (3D-vy av kortet).

Exempel på project.yaml-format:
```yaml
name: exempel
board: 14port
modules:
  - {id: st7735_tft, instance: screen, ports: [1, 2]}
  - {id: speaker, instance: speaker, ports: [3, 4]}
  - {id: button, instance: button, ports: [7]}
```
Modul-id:n: `aht20`, `button`, `dc_motor`, `distance_sensor`, `icm40608`, `microphone`, `neopixel`, `rotary_encoder`, `speaker`, `st7735_tft`.

## Idéer som diskuterats (SFI struken)
Bedömda mot 6 timmars byggtid och juryns kriterier:
- **Röst för personer som inte kan tala (AAC):** knappar + ratt + LLM bygger meningar + högtalare. AI central, stark känslomässigt. Juryn kommer fråga om Tobii Dynavox (stort svenskt bolag på området), så ni behöver en tydlig skillnad, t.ex. pris.
- **Läscoach för barn med dyslexi:** utbildningsbonus. Taligenkänning på barnröster är svårare.
- **Balanstränare mot fallolyckor hos äldre:** IMU på bältet, röstcoach. Starkt ekonomiskt argument, ingen utbildningsbonus.
- **Hörseltest för barn:** lätt att bygga, men AI blir svag (kriterium B). Får bara kallas screening.
- **Rytmstöd vid Parkinson-frysning:** IMU upptäcker frysning, högtalare/motor ger takt. Svårt att få detektionen pålitlig på en dag.
- Övriga: ljudlarm för döva, nattstöd vid demens, värmebölje-vakt för äldre, hjärnskakningstest för ungdomsidrott, mattecoach vid dyskalkyli, taltempo-coach vid stamning, rampkontroll för rullstolsburna.

## Rollfördelning (förslag, 4 personer)
1. Hårdvara/firmware (Atech SDK eller editor)
2. AI-pipeline på laptopen
3. Integration + webbvy i Lovable (krävs som prototyplänk)
4. Problem, användartester, letter of intent, slides, video (kodar inte)

## Tidsplan (förslag)
- 11:00–11:30 lås scope, fråga mentorn Nadjia (Atech), starta hotspot
- 11:30–13:00 parallellt bygge, delmål: varje del fungerar för sig
- 13:00–15:00 integrera hela flödet
- 15:00 funktionsstopp, testa på riktiga användare och filma
- 16:00–17:00 putsa, video, webbvy
- 17:00–17:30 slides och **lämna in 17:30**
- 17:45 demo för juryn

## Tips
- Öppna videon med problemet och en riktig siffra, visa sedan enheten.
- Testa på en riktig person under dagen och filma det.
- Ha en reservdemo som fungerar utan kortet om hårdvaran krånglar.
- Inga stora fixar de sista minuterna.
