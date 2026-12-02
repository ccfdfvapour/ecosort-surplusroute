# EcoSort & SurplusRoute

**Sort with confidence. Rescue what is still useful. Show the impact honestly.**

A complete local-first application for **Arbiter Hacks V1 · Rethinking Waste**. EcoSort reduces sorting contamination; SurplusRoute connects perishable food and reusable materials to community recipients. A delivery ledger keeps planned impact separate from confirmed demo activity.

![SurplusRoute desktop application](docs/screenshots/surplus-desktop.png)

[EcoSort screenshot](docs/screenshots/sorter-desktop.png) · [Impact ledger screenshot](docs/screenshots/impact-desktop.png) · [Validation results](VALIDATION.md)

## Run it

Requirements: **Python 3.10–3.12**, **Node.js 20.19+ or 22+**, npm. No API key, map account, or cloud service is required. Internet is needed for the initial dependency installation; subsequent local sorting, mapping and dispatch work without internet.

From the repository root, in ordinary **PowerShell; no elevation required**:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run.ps1
```

Open **http://127.0.0.1:8765**. The script creates an isolated Python environment, installs dependencies, builds the frontend, and serves the whole app from FastAPI. Keep the terminal running. To change ports, append `-Port 8766`.

On Linux/macOS:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm --prefix frontend ci
npm run build
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8765
```

For frontend development, keep FastAPI running on 8765 and run `npm --prefix frontend run dev` in a second terminal. Open http://127.0.0.1:5173; Vite proxies `/api` to FastAPI. `vite preview` previews assets only; use FastAPI for the complete app.

### Docker

```bash
docker build -t ecosort .
docker run --rm -p 8765:8080 -v ecosort-data:/app/data ecosort
```

The multi-stage image builds the frontend and runs FastAPI as a non-root user, with a persistent SQLite volume and health check. Open the same local URL. Docker is an alternative to the local setup.

### Demo data and persistence

The first startup seeds **5 fictional SF donors and 3 fictional recipients**, with expiry windows relative to startup. All impact counters start at **zero**. Seed data is inserted once; restarting does not replenish fulfilled quantities, reset expiries, or alter the ledger.

`ECOSORT_DB` selects the SQLite file (default `data/ecosort.sqlite3`). For a fresh demonstration, stop the server and choose a new database path before starting it. This preserves the previous demo’s receipts:

```powershell
$env:ECOSORT_DB = "data/demo-$(Get-Date -Format yyyyMMdd-HHmmss).sqlite3"; .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8765
```

## Try the complete flow

1. Open **EcoSort**, select a bundled real photograph, optionally describe its label, and choose US EPA, EU, China 4-Bin, or Campus Lab. Analyze to get a material estimate, preparation steps, confidence breakdown and contamination explanation. Upload or drag in your own JPEG/PNG/WebP image too.
2. Try a reference-checked sample sorting challenge. First attempts per participant/sample/profile populate the learning leaderboard. This is learner accuracy, not a claimed classifier benchmark.
3. Open **SurplusRoute**. Post a surplus item or add a shelter/recipient with quantity, expiry/window, coordinates, dietary and handling tags. Click map markers or cards, zoom, and drag the map.
4. Select vehicle capacity and route window, then **Optimize rescue route**. Inspect ordered pickup/delivery stops, elapsed ETAs, distance, potential diverted mass and any unassigned donors. Preview does not reserve stock or add impact.
5. For the demo, click **Confirm all stops delivered** to attest that the entire itinerary was completed. The backend revalidates stock, post snapshots and expiry feasibility, decrements both supply and demand atomically, and writes one receipt. Open **Impact ledger**, then **Our methodology**.

## Architecture

```text
React / TypeScript / Vite / Tailwind
  ├─ EcoSort: photo upload, samples, profiles, BYOK settings, learning challenge
  │    └─ Canvas color + texture + keyword fallback if API is unreachable
  ├─ SurplusRoute: posts, live countdowns, SVG pan/zoom route canvas, dispatch
  └─ Impact: delivery receipts, WARM methodology, learning leaderboard
             │ same-origin JSON / multipart API
FastAPI / Pydantic
  ├─ classifier.py → Pillow / NumPy visual features + keywords / vision adapters
  ├─ optimizer.py → SciPy Hungarian matching + constrained route insertion
  ├─ impact.py → versioned factors, units, assumptions
  └─ SQLite → posts, route snapshots, delivery ledger, reference challenges
```

The server serves the production React build. All sample images and map artwork are local. No remote fonts, map tiles, tracking, or hosted image dependencies are needed. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for photograph provenance and licensing.

### EcoSort: what the fallback actually does

The Python engine decodes and EXIF-orients an image, extracts RGB means/spread, hue histograms, saturation and edge-based texture, compares it with bundled photo feature vectors, and fuses these weak visual signals with explicit material keywords. The browser fallback independently computes Canvas color, saturation and neighbor-difference texture, compares local examples, and applies keywords and collection rules. Neither implementation returns a fixed result for every image. Image-only estimates carry a low confidence and review flag. Confidence scores are heuristic/self-reported, not calibrated probabilities or measured accuracy.

Supported categories: plastics **#1 PET, #2 HDPE, #3 PVC, #4 LDPE, #5 PP, #6 PS, #7 Other**, organics, paper/cardboard, metal, glass, e-waste, hazardous and residual. Actual polymer identity cannot be established from color. Sample labels are reference descriptions, not proof of chemistry. The reusable bottle is intentionally routed conservatively for resin/acceptance verification.

Profiles are **educational collection templates**, not national municipal policies. US EPA and EU acceptance varies locally; China uses Shanghai-inspired four-bin terminology; Campus Lab is an illustrative EHS policy. Lab contamination overrides ordinary collection. Film, PVC, foam and other polymers require specialist acceptance; compostable plastic does not automatically belong in organics. Guidance draws on [EPA recycling questions](https://www.epa.gov/recycle/frequent-questions-recycling), [European Commission compostable-plastics guidance](https://environment.ec.europa.eu/topics/plastics/bio-based-biodegradable-and-compostable-plastics_en), and [Shanghai sorting guidance](https://english.shanghai.gov.cn/en-Community/20231213/4d01af34ad254b83a60eafe4e9d95007.html).

### Live Vision BYOK

Expand **Vision AI settings**. Choose OpenAI-compatible vision (default base URL `https://api.openai.com/v1`, model `gpt-4o-mini`) or Gemini (default `gemini-2.5-flash`), enter a key and a supported vision model ID, then analyze. Provider/model availability depends on your account; identifiers are editable.

Only that analysis sends a resized image and the description to the selected provider. Keys stay in React memory and the request, never SQLite or browser storage. Gemini keys use a header. HTTPS-compatible endpoints reject private/local addresses and redirects. There is a 20-second provider timeout, response schema validation, and automatic local fallback for missing keys, network errors or invalid results. No provider error body or credential is returned to the browser. Live adapters are covered by mocked transport tests; paid live calls are not required or claimed as tested.

### Dispatch algorithm

1. Exclude expired/exhausted supply and demand. Match food to food and materials to materials. Require recipient dietary tags and cold-storage support; vegan supply satisfies vegetarian requirements.
2. Split each recipient’s remaining demand into conservative slots proportional to compatible donor mass. Build the weighted donor-to-slot graph; dummy slots permit unmatched donors.
3. Solve maximum-weight bipartite assignment with SciPy’s Hungarian solver. Edge score is `(1 + 4 × perishability) / max(0.25, hours_to_expiry) × allocated_kg / max(0.3, distance_km)`. Allocations are capped by donor mass, slot mass and vehicle capacity, and rounded down to grams.
4. In score order, test every pickup/delivery insertion pair, preserving pickup-before-delivery. Retain the feasible insertion with the smallest elapsed route time. Each candidate checks cumulative vehicle load, donor expiry, recipient window, and maximum route duration at **every stop**, including service time.

The matching objective is solved exactly **for the apportioned slot graph**; the combined allocation/routing problem is a heuristic, not a global optimum. A donor has at most one recipient per plan; several donors may serve one recipient. Conservative slots can leave demand or supply unused; optimize another route for the remainder. No planned stock reservations: conflicting or edited routes return HTTP 409 at confirmation. SQLite `BEGIN IMMEDIATE` and a unique route receipt prevent concurrent double credit.

Travel estimates use **Haversine distance × 1.25**, 24 km/h, 4 minutes of service per stop, central SF start, no traffic and no return leg. The API accepts a custom start and speed. The pan/zoom SVG is a geographic **schematic**, not street navigation. Time and impact outputs are estimates, not proof that food is safe to consume. Seed locations are fictional community examples.

### EPA WARM methodology

The versioned calculator is in [backend/app/impact.py](backend/app/impact.py). Source: [EPA WARM v16, December 2023, Organic Materials, Exhibit 1-10](https://www.epa.gov/system/files/documents/2023-12/warm_organic_materials_v16_dec.pdf#page=10).

| Pathway | Landfill baseline | Alternative | Units |
| --- | ---: | ---: | --- |
| Delivered food, disposal-only proxy | +0.50 | 0.00 | MTCO₂e / US short ton |
| Compost calculator reference | +0.50 | −0.15 | MTCO₂e / US short ton |

```text
estimated kg CO₂e avoided = food kg / 907.18474 × (baseline − alternative) × 1000
meal equivalents = delivered food kg / 0.5
diverted kg = confirmed delivered food kg + confirmed reusable material kg
```

The donation alternative of zero is **our disposal-only assumption**, not an EPA donation factor. Production has already occurred, so the ledger does not claim source-reduction credit. Compost is a tested reference calculation, not a recorded donation pathway. Reusable materials receive mass credit only. Meal equivalents are a stated app assumption. Transport emissions and region-specific differences are excluded; outputs are scenario estimates, not carbon offsets.

“Verified” means a reproducible receipt backed by validated stock and operator attestation. Delivery outcomes are not independently audited. Photo analysis and planned routes never generate ledger entries.

## API

Interactive schema: **http://127.0.0.1:8765/docs**.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health`, `/api/profiles`, `/api/samples` | Health and reference metadata |
| POST | `/api/classify` | Multipart `image`, `hint`, `profile`, optional `provider`, `api_key`, `endpoint`, `model` |
| GET / POST | `/api/posts` | List / create donors and recipients |
| PUT / DELETE | `/api/posts/{id}` | Replace unfulfilled post / remove post |
| POST | `/api/routes/optimize` | Capacity, time, start and speed; returns persisted plan |
| GET | `/api/routes/{id}` | Read plan and completion status |
| POST | `/api/routes/{id}/complete` | Atomic, idempotent all-stops delivery attestation |
| GET | `/api/impact` | Ledger, totals, methodology and learning board |
| POST | `/api/sort-checks` | Server-checked reference challenge; first attempt counts |

Posts require timezone-aware future `expires_at`, valid coordinates, positive quantities and normalized tags. Uploads accept JPEG/PNG/WebP, up to 8 MB and 20 megapixels. This is a single-community hackathon demo with shared data and a 150-post limit. It deliberately has no authentication, recipient vetting or production dispatch notifications. Use a local/trusted demo environment; public deployment needs access controls, rate limiting, audited food-handling procedures and a secured outbound provider gateway.

## Validation

PowerShell, repository root after setup:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify.ps1
```

Or run these separately:

```powershell
.\.venv\Scripts\python.exe -m pytest --cov=backend.app --cov-report=term-missing
```

```powershell
npm --prefix frontend run build
```

The suite uses isolated temporary databases and mocked provider transports. It covers all 14 material classes × 4 profiles, real bundled photographs, visual-only feature variation, invalid uploads, provider success/failure, URL guards, WARM units and differential factors, diet/cold-chain compatibility, assignment and load conservation, expiry feasibility, partial allocations, CRUD, persistence, stale plans, concurrent/idempotent confirmation and reference challenge scoring.

Browser QA exercises the actual production frontend: sample analysis, profile switching, posting, dispatch, completion, ledger, offline browser fallback and mobile layouts. Build output is ignored by Git and regenerated by the run script or Docker. For the 2–3 minute walkthrough, see [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

## License

MIT. Application license: [LICENSE](LICENSE). Bundled image attribution and upstream license: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
