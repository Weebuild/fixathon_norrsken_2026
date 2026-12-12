# Läckagevakt: dashboard i React

Samma dashboard som `dashboard/index.html` (campus, Studiecentrum, två Atech-kort, AI-modell, ventilpolicy, nattflöde), ombyggd i React med ny design.

```bash
cd dashboard-react
npm install
npm run dev        # http://localhost:5173, Chrome eller Edge för Web Serial
npm run build      # statiska filer i dist/, öppna via valfri webbserver
```

Demogenvägar som tidigare: `#view=building`, `#leak=B9`, `#hidden`.

## Struktur
| Fil | Innehåll |
|---|---|
| `src/engine/model.js` | System, ledningstyper, statusnivåer, sensorer (flyttat ordagrant) |
| `src/engine/views.js` | 3D-geometri för campus och Studiecentrum (flyttat ordagrant) |
| `src/engine/schematics.js` | SVG-scheman (flyttat ordagrant) |
| `src/engine/engine.js` | Simulering, AI-modell, ventilpolicy, nattflöde, larmlogg, store |
| `src/engine/boards.js` | Atech-kort via Web Serial, två kort, peer_alert, reservdemo |
| `src/engine/stage.js` | Three.js-renderer, kamera, klick, animation |
| `src/App.jsx` | Layout: toppfält, scen med lager och schema, inspektör med flikar |
| `src/components/` | Diagram, kontroller och panelen för Atech-korten |

Logiken är densamma som i `dashboard/index.html`. Ändrar ni eventnamn eller protokoll: uppdatera `src/engine/boards.js` och `docs/integrationsguide.md`.
