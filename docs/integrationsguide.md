# Integrationsguide: Atech-kortet → dashboarden

Målet: allt Riwan och Elias bygger på kortet ska gå rakt in i `dashboard/index.html` utan
specialkod, och allt Martin och Armin bygger i dashboarden ska läsa riktiga Atech-events.
Det här är kontraktet mellan de två sidorna.

## Så flödar datan

```
Atech-kort (firmware/lacksensor)  --USB, 115200 baud, en JSON-rad per event-->  dashboard (Web Serial i Chrome/Edge)
                                  <--actions, t.ex. neopixel_fill (valfritt)--
```

En rad från kortet ser alltid ut så här (det är Atechs eget format, ändra det inte):

```json
{"type":"event","payload":{"event_type":"sensor","key":"aht20_humidity","value":45.1,"source":"aht20"}}
```

## Kontraktet: event-nycklar

| key | typ | enhet | skickas av | blir i dashboarden |
|---|---|---|---|---|
| `microphone_level` | int | RMS 0–32767, var 250 ms | Atech (inbyggt) | `noise` = 20·log10(level) "dB" |
| `aht20_temperature` | float | °C, var 2 s | Atech (inbyggt) | `temp` |
| `aht20_humidity` | float | %RH, var 2 s | Atech (inbyggt) | `hum` |
| `imu_vibration` | float | g (RMS av \|a\|−1 g), var 500 ms | vår `loop` i `project.yaml` | `vib` |
| `icm40608_tilt`, `_orientation`, `_shake` | – | – | Atech (inbyggt) | ignoreras |

Dashboarden matchar på delar av nyckeln: `mic|level|sound|audio` → ljud, `hum` → fukt,
`temp|aht` → temperatur, `vib|accel|imu|...` → vibration. Byter ni instansnamn i `project.yaml`
(t.ex. `instance: th` ger `th_temperature`) fungerar det så länge ordet finns kvar i nyckeln.
**Nya mätvärden:** lägg till en rad i tabellen ovan och säg till Martin/Armin.

## För Riwan och Elias (firmware)

Projektet ligger i `firmware/lacksensor/project.yaml` och är validerat med `atech validate`.
Det är inte kompilerat än (första bygget laddar ner ca 2,4 GB).

1. Installera SDK:n (se `fixathon-physical-ai-kontext.md`), `cd firmware`.
2. Sätt in modulerna och **ändra portarna i `project.yaml`** så att de stämmer med kortet.
   Kör `atech view lacksensor` och jämför bilden med kortet i handen.
3. `atech validate lacksensor && atech upload lacksensor`, sedan `atech check`.
4. `atech monitor` ska visa `microphone_level`, `aht20_temperature`, `aht20_humidity` och `imu_vibration`.
   Blås på AHT20 (fukten ska stiga), knacka på bordet (vibration), prata nära mikrofonen.
5. Stäng `atech monitor` innan dashboarden ansluter: bara ett program kan ha porten.

Regler så att det fungerar i dashboarden:
- Egna events skickas **bara** i Atechs format, en rad var:
  `Serial.printf("{\"type\":\"event\",\"payload\":{\"event_type\":\"sensor\",\"key\":\"<namn>\",\"value\":%.3f}}\n", x);`
- Skriv ingen annan text till `Serial` (ingen `Serial.println("debug")`): den hamnar i dashboardens rådatalogg.
  Debugga i stället med ett eget event, t.ex. key `debug_xxx`.
- Blockera aldrig `loop` (ingen `delay`), använd `millis()`. Läs inte `Serial` själva.
- Skicka högst några events per sekund per nyckel; 250–500 ms räcker för modellen.
- `feedback: true` gör att skärmen och LED-griden visar mätvärdena lokalt. Vill ni rita eget på skärmen
  (t.ex. "LÄCKA"), sätt `feedback: false` och rita i `loop`.
- Idéer om tid finns: en knapp som skickar `{"key":"button_leak_test"}` för demon, eller ett event
  `leak_local` när fukten stiger snabbt (enkel tröskel på kortet som backup till AI:n).

## Ljuddetektorn i main.cpp (live-kortet i dashboarden)

`main.cpp` (Elias) analyserar mikrofonen på kortet och skickar egna rader. Dashboardens kort
"Live från Atech-kortet" läser dem och ritar varje bildruta, inte en gång per tick.

| type | när | payload |
|---|---|---|
| `tube_sound` | var 100 ms | `level`, `chunk`, `sharpness`, `flow_level`, `threshold`, `detected` |
| `tap_detected` / `tap_ended` | när ett knack/ljud börjar/slutar | `kind` (tap/sound), `level`, `count` … |
| `calibration` | start / klar (knappen eller `calibrate`) | `state`, `flow_level`, `threshold` |
| `button` | knapptryck | `pressed: true` |
| `settings` | efter `sensitivity`/`margin`/`flash` | `factor`, `margin`, `flash_ms` |

Kommandon från dashboarden: `calibrate`, `sensitivity <1.2–30>`, `reset_count` (knapparna under grafen).
Fukt och temperatur visas på live-kortet så fort kortet skickar `aht20_humidity`/`aht20_temperature`
(lägg till AHT20 i firmware). "Demo utan kort" kör samma rader simulerat; klicka i grafen för att knacka.

## Två kort på samma rörsystem

Dashboarden kan ha två Atech-kort anslutna samtidigt, med var sin USB-kabel. Klicka "Anslut kort A" och välj
den första porten, sedan "Anslut kort B" och välj den andra. Kort A driver nod S2/B2 och kort B nod S3/B3.

- När ett kort skickar `tap_detected` skickar dashboarden actionen `peer_alert` med kortets namn (`A` eller `B`)
  till det andra kortet. `main.cpp` larmar då i 1,5 s: LED-griden och knappen lyser lila, skärmen visar
  `PIPE!` och `FROM A`. Kortet bekräftar med raden `{"type":"peer_alert","payload":{"from":"A"}}`.
- Hör båda korten samma ljud (inom 0,6 s) jämför dashboarden ljudnivåerna och visar vilket kort källan
  ligger närmast. Hör bara ett kort ljudet ligger källan nära det kortet.
- Båda korten kör samma `main.cpp`, och samma firmware kan flashas på båda.
- "Demo" finns per kort. Med båda i demoläge betyder ett klick i ett korts graf ett knack vid det kortet.
  Det andra kortet hör knacket svagare.

## För Martin och Armin (software)

Dashboarden läser kortet i `connectSerial()` och `handleEvent()` i `dashboard/index.html`.
- `handleEvent` packar nu upp `payload` (det riktiga Atech-formatet) och ignorerar `ack`/`boot`-rader.
  Innan den ändringen hamnade inga riktiga värden i modellen: allt föll tillbaka på simulering.
- `icm40608_tilt` ignoreras, annars tolkades lutning i grader (0–180) som vibration och gav falsklarm.
- Live-värden går till nod S2 (campus) eller B2 (Studiecentrum), se `liveIdFor()`.
  Fler kort = fler noder: mappa t.ex. `source` eller ett eget `node`-fält till ett sensor-id.
- Värden som inte kommer från kortet (t.ex. vibration innan firmware är klar) simuleras fortfarande.
  Säg i demon vilken nod som är live; chippet "Atech-kort: live på S2" visar det.

Testa utan kort: kör en rad genom `handleEvent(JSON.parse(rad))` med raderna i tabellen ovan.
Testa med kort: `python3 -m http.server 8000` i `dashboard/`, öppna http://localhost:8000 i Chrome,
"Anslut Atech-kort". Rådatarutan visar varje rad från kortet.

## Actions från dashboarden till kortet (inbyggt nu)

Dashboarden skickar actions i Atechs format och väntar på `ack` innan nästa (max 600 ms).
Instansnamnen läses från kortets boot-rad, annars används namnen i `firmware/lacksensor/project.yaml`.

| När | action | value |
|---|---|---|
| Vid anslutning | `spk_set_volume` | `0.4` |
| Live-nodens status ändras | `neopixel_fill` | grön / gul / orange / röd |
| Live-noden når Läcka | `spk_play_rtttl` | kort larmsignal |
| Ventilen stängs (auto eller knapp) | `valve_speed` `200`, efter 1,5 s `valve_stop` | vrider avstängningsventilen |
| Ventilen öppnas igen | `valve_speed` `-200`, efter 1,5 s `valve_stop` | |

Motorn sitter på port 3 och högtalaren på 13–14 i `project.yaml`. Ändra portarna om de sitter annorlunda.
Testa från terminalen: `atech send valve_speed 200` och sedan `atech send valve_stop`.
Obs: `feedback: true` gör att standardvisningen också använder högtalaren och motorn. Om den låter eller
rör sig när den inte ska, sätt `feedback: false` (skärmen visar då inget själv).
