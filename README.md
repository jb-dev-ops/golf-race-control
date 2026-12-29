# Golf Race Control

A phone web app that shows rain and wind for each hole of a golf round, laid out like a race control wall. It runs in the browser with no server and no accounts.

- **Control:** headline, round timeline, tee-time comparison and all holes
- **Circuit:** course map coloured by the outlook for when you play each hole
- **Radar:** the last hour of observed rain
- **Telemetry:** rain by model, wind, chances and temperature
- **Pit wall:** the age and status of every source

## Develop

```bash
npm ci
npm run dev
npm test
npm run build
```

`e2e/smoke.mjs` drives a built copy at phone size. Set `CHROME` to a Chromium binary.

To make a course file, save an Overpass `out geom` reply and run `node scripts/build-course.mjs raw.json out.json`.

## Data and licences

- Course map: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). `src/course/*.osm.json` is under ODbL 1.0.
- Rain models: [Open-Meteo](https://open-meteo.com/), CC BY 4.0, non-commercial use
- Radar, forecasts and alerts: NOAA and the National Weather Service
- Coastline: Natural Earth, public domain
- Font: Saira Condensed, SIL Open Font Licence

This is a personal project. It is not affiliated with any golf club or racing series. It is not a safety device and does not detect lightning.
