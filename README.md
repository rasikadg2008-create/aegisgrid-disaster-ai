# AegisGrid — Agentic AI Disaster Intelligence & Emergency Response Platform

A full-stack disaster intelligence and emergency response decision-support platform built with React, TypeScript, Tailwind CSS, Express, Leaflet, Turf.js, and Google Gemini multimodal AI (`@google/genai`).

## Features & Architecture

- **Command Center**: Real-time computed metrics from application state, searchable active scenarios table, recent analysis activity, and resource readiness overview.
- **Disaster Analysis Workspace**:
  - Drag-and-drop image upload (JPEG, PNG, WebP) with client-side compression and size/type validation.
  - Incremental HTML5 MP4 video frame extraction with configurable interval and frame limits (without buffering entire videos in base64 memory).
  - Multi-Temporal Comparison Mode (Image A earlier vs. Image B later) with explicit alignment limitations.
  - Configurable transparent Priority Scoring weights and Nominatim location geocoding.
- **Interactive Disaster Map**: React-Leaflet map with OpenStreetMap tiles, layer toggles (incidents, risk zones, hospitals, shelters, fire stations, roads, staged resources), severity & object filters, OSRM road routing (with Turf.js geodesic fallback), and explicit handling of ungeolocated incidents.
- **6-Agent Orchestrator Pipeline**:
  1. **Image Intelligence Agent** — Multimodal feature extraction via `VisionProvider` (`GeminiVisionProvider` + `FutureObjectDetectionProvider` plug-in interface).
  2. **Damage Assessment Agent** — Structured severity classification (`No obvious damage`, `Low`, `Moderate`, `Severe`, `Unknown / insufficient evidence`) with explicit evidence & limitations.
  3. **Geospatial Intelligence Agent** — Enforces coordinate provenance; never invents GPS locations; flags missing camera pose/intrinsics as `"Geolocation unavailable — approximate incident location only."`
  4. **Accessibility & Spatial Analysis Agent** — Computes Turf.js distances to mapped facilities and reports missing road-closure datasets honestly.
  5. **Emergency Priority Agent** — Deterministic, configurable weighted priority scoring with explainable reasons and uncertainty.
  6. **Response Planning Agent** — Generates resource staging proposals with mandatory `"Human approval required before deployment."` review gate.
- **Georeferencing Validation**: Audits camera intrinsics/GNSS metadata and evaluates ground-control positional error in metres against the 10 m evaluation target.
- **Exports & Reporting**: Printable assessment dossier plus CSV, RFC 7946 GeoJSON, and JSON exports.

## Local Setup & Running

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` (never commit `.env`):

```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
GEMINI_MODEL="gemini-4-hydrogen"
PORT="3000"
```

### 3. Start Full-Stack Development Server

```bash
npm run dev
```

This starts the Express backend (`server.ts`) with Vite middleware on `http://localhost:3000`.

### 4. Build & Production Start

```bash
npm run build
npm start
```

### 5. Run Tests & Type-Check

```bash
npm run lint
npm test
```

## Demo Mode vs. Live AI Mode

- **Demo Mode (`DEMO / SIMULATED DATA`)**: Works completely offline without any API keys. Includes sample flood, earthquake, and cyclone scenarios, sample generated aerial imagery, simulated facility overlays, and sample georeferencing checkpoints.
- **Live AI Mode**: Sends compressed imagery and sanitized scenario context to `POST /api/analyze`, which invokes `@google/genai` strictly server-side. If `GEMINI_API_KEY` is missing, invalid, or quota-limited, the UI displays the exact error with retry and Demo Mode options rather than silently faking results.

## Real vs. Simulated Capabilities

| Feature | Implementation Status | Notes |
| --- | --- | --- |
| Gemini Multimodal Analysis | Real (when `GEMINI_API_KEY` is set) | Server-side `@google/genai` with Zod schema validation |
| OpenStreetMap Basemap | Real | Leaflet + OSM raster tiles with attribution |
| Nominatim Geocoding | Real | Rate-limited (1 req/sec) OSM search with manual fallback |
| OSRM Road Routing | Real with fallback | Uses OSRM public endpoint; falls back to Turf.js straight-line distance |
| Dedicated CV Object Detection | Interface stub (`FutureObjectDetectionProvider`) | Gemini visual regions are labeled `"AI visual assessment — not a verified object-detection model."` |
| Sample Facilities & Demo Scenarios | Simulated (`DEMO / SIMULATED DATA`) | Clearly tagged as demo fixtures |
| ISRO / EO SAR Satellite Feed | Stub / Unavailable | Modular provider interface prepared for future integration |

## Security Safeguards

- `GEMINI_API_KEY` is read strictly on the server and never exposed to client bundles.
- API routes enforce Zod input validation, rate limiting (`express-rate-limit`), payload size caps, filename sanitization, and prompt-injection text wrapping.
- AI recommendations are strictly decision-support and require human approval (`requiresHumanApproval: true`).
- No facial recognition or personal identity inference is performed.
