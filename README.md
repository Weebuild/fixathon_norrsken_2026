# Läckagevakt för ledningsnät (Fixathon Lund 2026, Physical AI / Atech)

Sensornoder byggda på Atech-kittet mäter ljud, fukt, temperatur och vibration vid rör.
En AI-modell lär sig varje nods normalläge och larmar när avvikelserna tyder på en läcka.
Dashboarden visar LTH-campus och Studiecentrum i 3D, med en nod live från kortet.

- **Live:** https://weebuild.github.io/fixathon_norrsken_2026/ (React-dashboarden), `/klassisk/index.html` och `/klassisk/villa.html` (de gamla sidorna), `media/` (video och bilder).
- **`PROJEKT.md`: allt om projektet, börja här** (idé, hårdvara, firmware, AI, tvåkortssystem, flashning, demo).
- `dashboard/index.html`: dashboarden. Kör `python3 -m http.server 8000` i `dashboard/`, öppna i Chrome/Edge.
- `firmware/lackdetektor/`: firmwaren som körs på båda korten, med AI-modellen, inspelnings-UI och träning.
- `docs/integrationsguide.md`: dataformatet mellan kort och dashboard.
- `fixathon-physical-ai-kontext.md`: eventet, roller, hårdvara och Atech-kommandon.

Team: Riwan och Elias (firmware), Armin och Martin (software).
