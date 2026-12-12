# Läckagevakt för ledningsnät (Skåne Fixathon 2026, Lund, Physical AI / Atech)

Sensornoder byggda på hårdvaruplattformen Atech mäter förändringar i vattenledningar. En regressionsmodell lär sig varje nods normalläge och larmar när avvikelser tyder på en läcka. Webgränssnittet visar en 3D-modell av systemet som helhet och låter en operatör identifiera exakt var läckan har skett.

- **Live:** https://weebuild.github.io/fixathon_norrsken_2026/ (React-dashboarden), `/klassisk/index.html` och `/klassisk/villa.html` (de gamla sidorna), `media/` (video och bilder).
- **`PROJEKT.md`: allt om projektet, börja här** (idé, hårdvara, firmware, AI, tvåkortssystem, flashning, demo).
- `dashboard/index.html`: dashboarden. Kör `python3 -m http.server 8000` i `dashboard/`, öppna i Chrome/Edge.
- `firmware/lackdetektor/`: firmwaren som körs på båda korten, med AI-modellen, inspelnings-UI och träning.
- `docs/integrationsguide.md`: dataformatet mellan kort och dashboard.
- `fixathon-physical-ai-kontext.md`: eventet, roller, hårdvara och Atech-kommandon.

Team: Riwan Alberkawi, Martin Pranjic, Elias Åradsson, Armin Beiragh
