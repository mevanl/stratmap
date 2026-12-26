# StratMap

Client-side tactical and strategic battle map studio built with **MapLibre GL JS**, **TypeScript**, and a thin **React + Tailwind CSS** UI shell. Draw NATO APP-6 and wargame-style unit counters, curved tapered attack arrows, sided frontlines, control zones, and annotations directly on real-world maps—with zero backend required.

**Live App:** https://mevanl.github.io/stratmap/

---

## Tech Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Build & Language** | Vite 6, TypeScript 5.8 (strict) | Fast dev server, ES2023 target, chunked static builds |
| **Map Engine** | MapLibre GL JS 5 | WebGL vector & raster map rendering, native tactical layers, canvas PNG export |
| **Basemaps** | OpenFreeMap, OpenTopoMap, OSM, Esri | Free, no-API-key vector/topo/OSM/satellite tiles |
| **Symbology** | `milsymbol` + custom SVG generator | NATO APP-6 / MIL-STD-2525C counters + wargame-style icon counters |
| **State & History** | Zustand (vanilla store) | Framework-free state store with 60-step Undo/Redo & gesture snapshots |
| **Local Persistence** | IndexedDB (`idb`) + JSON export | Debounced auto-caching in browser + versioned `.stratmap.json` save/open |
| **UI Shell** | React 19, Tailwind CSS v4, Lucide | Floating light/dark HUD, context inspector, accessible toolbar |
| **Quality & Tests** | ESLint 10 (`sonarjs`, `unicorn`, `typescript-eslint`), Vitest | SonarQube-aligned static analysis + unit tests |

---

## Quick Start

### Prerequisites
* **Node.js 24+** (matches CI in `.github/workflows/`)
* **npm 11+**

### Install & Run

```bash
git clone https://github.com/mevanl/stratmap.git
cd stratmap
npm install
npm run dev
```

Open `http://localhost:5173/`.

### NPM Scripts

| Command | What it runs |
| --- | --- |
| `npm run dev` | Starts Vite dev server with HMR at `/` |
| `npm run build` | Type-checks (`tsc --noEmit`) and builds production bundle into `dist/` |
| `npm run preview` | Serves the production `dist/` bundle locally |
| `npm run typecheck` | Runs `tsc --noEmit` across `src/` |
| `npm run lint` | Runs ESLint across the repo (SonarJS, Unicorn, type-checked TS, React Hooks) |
| `npm test` | Runs the Vitest unit test suite (`vitest run`) |

To test a GitHub Pages subpath build locally:

```bash
# PowerShell
$env:VITE_BASE_PATH='/stratmap/'; npm run build

# Bash / macOS / Linux
VITE_BASE_PATH=/stratmap/ npm run build
```

---

## Architecture

StratMap keeps all map rendering, geometry math, symbology, state management, and persistence inside a **pure, framework-free TypeScript core (`src/core/`)**. React (`src/ui/`) acts strictly as a thin floating HUD subscribing to narrow store slices.

```mermaid
flowchart LR
  UI["src/ui/ (Thin React HUD)"] -->|actions| Store["src/core/store.ts (Vanilla Zustand + Undo/Redo)"]
  Store -->|slice subscriptions| UI
  Store -->|debounced auto-save| IDB["src/core/persistence.ts (IndexedDB + .stratmap.json)"]
  Store -->|state diffs| Controller["src/core/mapController.ts"]
  Controller --> Geo["src/core/mapGeoJson.ts + geometry.ts"]
  Controller --> Cache["src/core/mapImageCache.ts + symbols.ts"]
  Geo --> MapLibre["MapLibre GL JS WebGL Layers (mapLayers.ts)"]
  Cache --> MapLibre
```

### Key Design Decisions
* **100% WebGL tactical rendering (no DOM markers):** Units, arrows, frontlines, hatched zones, and labels all render inside MapLibre's native WebGL layers (`stratmap-*`). This keeps panning/zooming at 60 FPS with hundreds of units and lets **Export PNG** capture the entire battle map in a single canvas frame.
* **Web Mercator-isotropic geometry (`src/core/geometry.ts`):** Control points are unwrapped across the ±180° antimeridian and projected to EPSG:3857 meters before applying centripetal Catmull-Rom smoothing (α = 0.5), perpendicular offsets, arrowheads, and frontline ticks—preventing latitude distortion across Europe or polar regions.
* **Zero-XSS symbology (`src/core/symbols.ts`, `src/ui/SymbolPicker.tsx`):** Imported faction hex colors are strictly validated (`sanitizeHexColor`) and UI previews render via isolated `data:image/svg+xml` `<img>` tags rather than `dangerouslySetInnerHTML`.
* **Light & dark theming (`index.html`, `src/core/theme.ts`, `src/index.css`):** Uses `<meta name="color-scheme">` + an inline anti-FOUC bootstrap script + CSS `light-dark()` tokens with full non-`light-dark()` fallbacks and cross-tab `storage` sync.

---

## Repository Structure

```text
├── .github/workflows/
│   ├── ci.yml                     # Lint, test & build on develop and PRs
│   └── deploy-prod.yml            # Lint, test, build -> GitHub Pages -> GitHub Release on prod
├── index.html                     # Entry HTML + synchronous anti-FOUC color-scheme script
├── eslint.config.js               # Flat ESLint config (SonarJS, Unicorn, type-checked TS, React Hooks)
├── vite.config.ts                 # Vite config with dynamic VITE_BASE_PATH & manual chunks
└── src/
    ├── index.css                  # Tailwind v4 + light/dark tokens, forced-colors, scrollbars
    ├── main.tsx                   # React root mount
    ├── core/
    │   ├── types.ts               # Versioned .stratmap.json v1 schema & entity unions
    │   ├── defaults.ts            # Unit/echelon catalogs, default factions, hex sanitizer, IDs
    │   ├── store.ts               # Vanilla Zustand store, undo/redo, debounced IndexedDB sync
    │   ├── persistence.ts         # IndexedDB (idb) + strict schema validation + JSON import/export
    │   ├── basemaps.ts            # Basemap styles, strategic clutter toggles, MAP_ERAS hook
    │   ├── geometry.ts            # Centripetal Catmull-Rom, tapered arrows, frontlines, centroids
    │   ├── symbols.ts             # NATO (milsymbol) + wargame SVG rasterizer + hatch patterns
    │   ├── theme.ts               # Color-scheme preference controller + cross-tab sync
    │   ├── mapLayers.ts           # Declarative MapLibre source/layer specs + theme paint updater
    │   ├── mapGeoJson.ts          # Pure entity & live-draft GeoJSON feature builders
    │   ├── mapImageCache.ts       # Style-epoch guarded WebGL sprite cache with texture eviction
    │   ├── mapController.ts       # MapLibre lifecycle, select/drag/touch/vertex tools, PNG export
    │   └── __tests__/             # Vitest unit tests for core modules
    └── ui/
        ├── App.tsx                # Top-level layout, landmarks, global keyboard shortcuts
        ├── MapCanvas.tsx          # Imperative MapController mount wrapper
        ├── TopBar.tsx             # Title, File menu (New/Open/Save/PNG), cache badge, theme toggle
        ├── ToolDock.tsx           # Accessible role="toolbar" with roving-tabindex fallback
        ├── RightPanel.tsx         # Collapsible context panel shell
        ├── EntityInspector.tsx    # Selected entity editor (gesture-scoped undo)
        ├── ToolBrushPanel.tsx     # Active drawing tool preset panel
        ├── ForcesLayersPanel.tsx  # Faction CRUD + Map Elements list
        ├── InspectorControls.tsx  # Shared faction pills, sliders, arrow/frontline/zone/text fields
        ├── SymbolPicker.tsx       # NATO APP-6 & Wargame Icons selector with live previews
        ├── BasemapSwitcher.tsx    # Basemap style switcher, clutter toggles & Era display
        ├── DrawingHint.tsx        # Contextual live-status hint bar while drawing
        └── useStratStore.ts       # Zustand & useSyncExternalStore React hooks
```

---

## Data Model & Extension Guide

Saved maps use a versioned JSON schema (`schemaVersion: 1` in `src/core/types.ts`, published at `https://mevanl.github.io/stratmap/schemas/stratmap.v1.schema.json` via `public/schemas/stratmap.v1.schema.json`).

### AI-Generated Battle Maps
* Use **StratMap menu → Copy AI Prompt** to copy a self-contained prompt template (auto-synced with all valid unit types, echelons, arrow/frontline styles, and `[longitude, latitude]` rules) into any LLM.
* Use **StratMap menu → Paste / AI JSON…** (or open a `.stratmap.json` file) to load raw JSON or markdown ` ```json ` blocks directly.
* The importer accepts both canonical `entities` records and AI-friendly arrays (`entities: [...]`), top-level `entities` shorthand, faction references by `id` or `name`, and automatically fits the camera to the battlefield when `camera` is omitted.

```json
{
  "schemaVersion": 1,
  "id": "map-...",
  "title": "Operation Example",
  "updatedAt": 1735200000000,
  "camera": { "center": [12.5, 49.5], "zoom": 4.5, "bearing": 0, "pitch": 0 },
  "mapConfig": {
    "basemapId": "strategic",
    "eraId": "modern",
    "showModernRoads": false,
    "showModernLabels": true
  },
  "factions": [{ "id": "faction-blue", "name": "Blue Force", "color": "#2563eb", "affiliation": "friend" }],
  "activePhaseId": "phase-1",
  "phases": [{ "id": "phase-1", "name": "Phase 1", "order": 0, "entities": {} }]
}
```

### Adding Historical Map Eras
1. Register a new `MapEraDefinition` in `MAP_ERAS` (`src/core/basemaps.ts`), setting `suppressModernBorders: true` and pointing `borderOverlayUrl` at a GeoJSON/PMTiles border dataset (e.g., `historical-basemaps` or OpenHistoricalMap exports) or georeferenced raster tiles.
2. Load and attach the era's border source/layer inside `MapController` on `style.load` when `era.borderOverlayUrl` is defined.
3. Expose an era selector inside `src/ui/BasemapSwitcher.tsx` bound to `updateMapConfig({ eraId })`.

### Adding Phase-Based Battle Animations
The document schema already stores entities under `phases: BattlePhase[]` with stable entity UUIDs, and MapLibre rendering is a pure function of state (`buildEntityFeatureCollections`).
1. Add phase CRUD actions (`addPhase`, `duplicatePhase`, `setActivePhase`) in `src/core/store.ts`.
2. Build an interpolator (`interpolatePhases(phaseA, phaseB, t)`) that lerps unit positions/rotations, trims arrow curves (`0 → t`), and cross-fades zones/frontlines.
3. Feed the interpolated phase into `buildEntityFeatureCollections` on `requestAnimationFrame` from a bottom timeline scrubber component.

### Adding New Unit Types or Entity Kinds
* **Unit types:** Append an entry to `UNIT_TYPES` in `src/core/defaults.ts` (including its 6-character MIL-STD-2525C function code), add its generic SVG silhouette in `getGenericIconMarkup` (`src/core/symbols.ts`), and add it to the `UnitTypeId` union in `src/core/types.ts`. Run `npm test` to verify `milsymbol` validates all 4 affiliations automatically.
* **New entity kinds:** Extend the `BattleEntity` discriminated union in `src/core/types.ts`, add strict sanitization in `src/core/persistence.ts`, emit its GeoJSON in `src/core/mapGeoJson.ts`, and add its inspector/brush fields in `src/ui/InspectorControls.tsx`.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `V` | Select / Edit tool |
| `U` | Place Unit tool |
| `A` | Attack Arrow tool |
| `F` | Frontline tool |
| `Z` | Control Zone tool |
| `T` | Text Label tool |
| `Enter` / Double-click | Finish current arrow, frontline, or zone |
| `Backspace` | Remove last waypoint while drawing (or delete selected entity) |
| `Delete` | Delete selected entity |
| `Esc` | Cancel draft → exit tool → deselect entity |
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Redo |
| `Ctrl+S` / `Cmd+S` | Download `.stratmap.json` |

---

## Code Quality & Testing

* **Linting (`npm run lint`):** Enforces zero warnings/errors across `src/` with `eslint-plugin-sonarjs` (Cognitive Complexity capped at `15`), `eslint-plugin-unicorn` (SonarQube `S77xx` parity), type-checked `typescript-eslint` (`prefer-readonly`, `no-floating-promises`, `no-deprecated`, etc.), and `eslint-plugin-react-hooks`.
* **Unit Tests (`npm test`):** Pure core modules are tested with Vitest (`src/core/__tests__/`):
  * `persistence.test.ts` — v1 round-trips, XSS hex color stripping, malformed entities/phases, prototype-pollution key rejection
  * `symbols.test.ts` — full 12 × 4 NATO SIDC validity matrix via `milsymbol`, SVG sanitization, color mixing
  * `geometry.test.ts` — Mercator round-trips, city-scale vs. continental scaling, 180° foldbacks, antimeridian crossings, Shoelace centroids
  * `store.test.ts` — multi-phase faction migration, undo/redo faction reconciliation, zoom-scaled duplication, hydration race protection
  * `mapGeoJson.test.ts` — feature generation for all 5 entity kinds, visibility filtering, handles, draft previews
  * `theme.test.ts` — SSR/Node-safe preference switching and listener notifications

---

## Branching, CI & Deployment

* **`develop` (default branch):** Active development branch. Pushes to `develop` and pull requests targeting `develop` trigger `.github/workflows/ci.yml` (`npm run lint`, `npm test`, `npm run build`).
* **`prod` (release branch):** Pushing to `prod` triggers `.github/workflows/deploy-prod.yml`, which:
  1. Runs lint, unit tests, and builds with `VITE_BASE_PATH=/stratmap/` (and injects Cloudflare Web Analytics when the `CF_ANALYTICS_TOKEN` repository variable is set)
  2. Deploys `dist/` to GitHub Pages (`https://mevanl.github.io/stratmap/`)
  3. Creates a GitHub Release tagged `v<version>` from `package.json` (falling back to `v<version>-<run_number>` if that tag already exists) with auto-generated release notes and a link to the live site.

### Analytics (Optional)
Production builds automatically inject the privacy-first Cloudflare Web Analytics beacon when `VITE_CF_ANALYTICS_TOKEN` is provided (it is omitted during `npm run dev` and whenever unset). In GitHub, add your site token under **Settings → Secrets and variables → Actions → Variables** as `CF_ANALYTICS_TOKEN`.

### Cutting a New Release

```bash
# On develop: optionally bump package.json version (e.g., 0.1.0 -> 0.2.0)
npm version minor --no-git-tag-version
git commit -am "Bump version to 0.2.0"
git push origin develop

# Promote develop -> prod to deploy & mint the GitHub Release
git checkout prod
git merge develop
git push origin prod
git checkout develop
```

---

## Post-MVP Roadmap

* Historical border era packs (e.g., 1815, 1914, 1939, Cold War) plugged into `MAP_ERAS`
* Multi-phase battle timeline and interpolated unit/arrow animation playback (including video exporting)
* Distance measurement & dynamic map scale bar
* Custom icon/flag uploads stored locally in IndexedDB

---

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-or-later`).

