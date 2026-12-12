# Demorigg: äkta läcka, äkta avstängning

En liten rigg där riktigt vatten rinner i en slang förbi Atech-kortet. Ni öppnar en läcka, kortet hör och känner den, dashboarden larmar och DC-motorn klämmer av slangen.

```
 vatten in ──► [02 klämventil på motorn] ──► [06 läckkoppling, M3-skruv] ──► vidare till hink
                     │ port 6                       │ droppar i 07 droppskål
                ┌────┴─────────────────────────────────────┐
                │ 01 kortbricka med Atech-kortet           │  mikrofon (port 1–2) och AHT20 (port 3)
                └──────────────────────────────────────────┘  sitter närmast läckan
```

## Öppna i Fusion

- **Hela riggen:** `step/00_hela_riggen.step` (Arkiv > Öppna). Kortet, motorn och slangen finns med som referensblock och ska inte skrivas ut.
- **En del i taget:** `step/01_…` till `step/07_…`.
- **Direkt till slicern:** `stl/`. Skriv inte ut `00_hela_riggen_REFERENS.stl`.

STEP-filerna öppnas som vanliga kroppar i Fusion, utan parametrisk historik. Ändra måtten överst i `build_rig.py` och kör om skriptet (`pip install cadquery`, `python build_rig.py`), eller redigera direkt i Fusion.

## Mät först (5 min, innan ni skriver ut allt)

Måtten kommer från Atechs CAD-data (`atech sim-assets`), men portplaceringen där är en platshållare. Kolla på riktiga hårdvaran:

1. **Motorhuset:** sticker det ut ca 19 mm utanför kortets kant, med axeln vågrätt utåt? Huset ska vara ca 19,5 × 20 × 19 mm.
2. **Axeln:** 3 mm? D-formad (med en flata) eller rund? Rund axel: sätt `SHAFT_FLAT = SHAFT_D` och kör om.
3. **Axelns höjd:** ca 16 mm över bordet när kortet ligger i brickan.
4. **Slangen:** ytterdiameter och innerdiameter. Standard är 6 × 8 mm silikonslang (`TUBE_ID`, `TUBE_OD`).

**Skriv ut 02 och 03 först (ca 40 min)** och provmontera på motorn innan resten.

## Delar

| # | Del | Antal | Tid ca* | Kommentar |
|---|---|---|---|---|
| 01 | Kortbricka | 1 | 1 h 15 min | Kortet ligger i brickan. Urtag för motorn (port 6) och USB-C |
| 02 | Ventilhus | 1 | 45 min | Hylsan träs på motorhuset. Kammen och kolven sitter inuti |
| 03 | Kam | 1 | 5 min | Pressas på axeln. Skåran markerar högsta punkten (= stängd) |
| 04 | Kolv | 1 | 5 min | Kläms mellan kammen och slangen |
| 05 | Slanghållare | 2 | 2 × 25 min | Håller slangen i samma höjd som ventilen (ca 31 mm) |
| 06 | Läckkoppling | 1 | 20 min | Hullingar för 6 mm slang. M3-skruv i sidan: skruva ut = läcka |
| 07 | Droppskål | 1 | 50 min | Under läckkopplingen |

*PLA, 0,2 mm lager, 4 väggar, 25 % fyllnad. **06: 100 % fyllnad och 5 väggar, utskriven stående**, annars läcker den genom plasten. Inget stödmaterial behövs om delarna ligger som i filerna. 02 behöver stöd bara under bryggan om skrivaren inte klarar en 13 mm brygga.

## Köp eller låna

- **Silikonslang 6 × 8 mm**, ca 1 m. Mjuk slang går att klämma av, PVC-slang är för styv.
- **M3-skruv**, 8–10 mm, plus lite vaselin eller silikonfett som tätning.
- **Vattenkälla:** en hink eller PET-flaska som står högt (självfall, enklast och tryggast) eller en liten akvariepump. Kran går också men kräver adapter från kran till 6 mm slang, och trycket blir för högt för en utskriven klämventil.
- Buntband, dubbelhäftande tejp, hushållspapper och en hink att leda ut vattnet i.

## Montering

1. Lägg kortet i **01** med modulerna enligt `firmware/lacksensor/project.yaml` på den här branchen:
   - mikrofon port 1–2, AHT20 port 3, IMU port 4, **motor port 6**
   - LED-grid 7, skärm 9–10, högtalare 13–14
2. Skjut in **04 kolven** från sidan i ventilhusets kammare. Håll **03 kammen** i kammaren underifrån.
3. Trä **02** på motorhuset så att axeln går in i kammens D-hål. Säkra med buntband i spåret.
4. Lägg slangen genom ventilen (under bryggan), sedan i **05** slanghållarna och vidare till **06** läckkopplingen över **07** droppskålen.
5. Tejpa fast foten på 02, 01 och 05 på en skiva så att inget glider.
6. Kalibrera motorn: `atech send valve_speed 150` och `atech send valve_stop`. Justera tills kammen vrids ett halvt varv. Skriv in tiden som `VALVE_MS` i `dashboard/index.html`.

## Demon (6 min vid juryns bord)

1. Vattnet rinner och dashboarden visar Studiecentrum, där B2 är live från kortet.
2. Skruva ut M3-skruven ett varv. Det väser och droppar.
3. Mikrofonen hör läckan och AHT20 känner fukten (använd **ljummet vatten**, då stiger fukten snabbare).
4. Risken går till Läcka. LED-gridet blir rött och högtalaren piper.
5. Motorn vrider kammen och slangen kläms av. Det slutar droppa.
6. Literräknaren stannar. Visa "Sparat ≈ … liter" och prognosen för campus.

Säg högt att motorn står för en motorstyrd zonventil, samma typ som i en vattenfelsbrytare.

## Säkerhet

Håll kortet och USB-kabeln ovanför och vid sidan av läckan, aldrig under den. Rikta skruvhålet nedåt mot droppskålen. Ha hushållspapper framme.
