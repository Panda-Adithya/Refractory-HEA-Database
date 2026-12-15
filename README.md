# Refractory HEA Explorer — GitHub Pages

A browser-based alloy composition and thermodynamic explorer reconstructed from the supplied `DataHEA_WB.xlsx` workbook.

## What is included

- `index.html` — application interface
- `assets/style.css` — responsive styling
- `assets/app.js` — browser-side calculations and Plotly visualisations
- `data/hea-data.json` — extracted elemental property table, Miedema interaction matrix, default composition and workbook thresholds

## Deploy to your existing GitHub Pages repository

1. Back up the current repository contents.
2. Copy `index.html`, `assets/` and `data/` into the repository root.
3. Keep your existing database page if you want both tools available. A convenient arrangement is:
   - `index.html` (this explorer)
   - `database/` (your existing workbook viewer, if moved into a subfolder)
   - `assets/`
   - `data/`
4. Commit and push to the `main` branch.
5. Open the GitHub Pages URL and test the application in a private/incognito browser window.

If you prefer to keep your existing workbook viewer as the homepage, place this application in a subfolder such as `/alloy-explorer/` and update `DATA_URL` in `assets/app.js` only if you change the data folder layout.

## Run locally

From this directory, start a local web server:

```bash
python -m http.server 8000
```

Open `http://localhost:8000`.

Do not open `index.html` directly with `file://`; browsers block the JSON fetch in that mode.

## Scientific implementation notes

The calculations reproduce the relationships found in the workbook's `Data` sheet:

- Weight fraction: proportional to atomic fraction × atomic mass.
- Mean density: `Σ(cᵢ Aᵢ) / Σ(cᵢ Aᵢ / ρᵢ)`.
- Mean metallic radius: `Σ(cᵢ rᵢ)`.
- `Δχ`: `100 × sqrt(Σ cᵢ(1 − χᵢ/χ̄)²)`.
- `δ`: `100 × sqrt(Σ cᵢ(1 − rᵢ/r̄)²)`.
- VEC: `Σ(cᵢ VECᵢ)`.
- `Tm`: `Σ(cᵢ Tm,ᵢ)`.
- `ΔSmix`: `−R Σ(cᵢ ln cᵢ)`, with `R = 8.314`.
- `ΔHmix`: `2 × ΣᵢΣⱼ(Hᵢⱼ cᵢ cⱼ)`, matching the workbook's `0.5 × 4 × SUM(...)` calculation.
- `Ω`: `Tm × ΔSmix × 0.001 / |ΔHmix|`.
- `Λ`: `ΔSmix / δ²`.
- `γ`: ratio of the workbook's `wL` and `wS` radius expressions.

The application intentionally uses the workbook's direct `at% / 100` convention. It warns if the entered atomic percentages do not sum to 100%; it does not silently normalise the inputs.

The Miedema matrix has 73 element symbols. Element choices without Miedema data are omitted from the input selector, because the source workbook's lookup would not return a valid pair interaction for them.

## Important validation notice

The original workbook's default composition is included as the initial example. Before relying on this web implementation for research, compare multiple compositions against Excel, including:
- all workbook reference values,
- two-element systems,
- systems with 3–8 elements,
- edge cases involving very small concentrations,
- elements with missing elemental-property data.

This is a reproduction of workbook logic, not an independent validation of the Miedema model or alloy classification criteria.

## Public-data warning

GitHub Pages is public. `data/hea-data.json` contains the elemental properties and Miedema interaction matrix used by the application, and visitors can inspect or download this JSON even though there is no workbook download button. Do not publish data or methods you need to keep confidential.

Plotly.js is loaded from the public Plotly CDN; Google Fonts are loaded from Google Fonts.
