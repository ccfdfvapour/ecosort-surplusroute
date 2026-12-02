# Competition: Arbiter Hacks V1 — Theme Track: Rethinking Waste ($7,800 Prize Pool, Deadline: Dec 21, 2026)
URL: https://arbiter-hacks-v1.devpost.com/
Track: Theme Track ("Rethinking Waste" — judged separately against dedicated rubric for waste reduction, sorting, or recycling impact).

## Product Blueprint: EcoSort & SurplusRoute — AI Visual Waste Sorter + Zero-Waste Surplus Routing Engine
Build a genuinely useful, full-stack web application that directly moves the needle on BOTH household/campus recycling contamination AND perishable food/material surplus waste:

1. **Module 1: AI Visual Waste Sorter & Contamination Guard (`EcoSort`)**:
   - Upload or snap a photo (or select from real bundled sample waste items) -> identifies material category (Recyclable Plastics #1-#7, Compostable Organics, E-Waste, Hazardous, Landfill) with confidence breakdown, exact preparation steps (e.g., "rinse & remove cap"), local municipal rule profile selector (US EPA / EU / China 4-Bin / Campus Lab), and explains *why* mis-sorting contaminates an entire batch.
   - Supports live Vision LLM (OpenAI-compatible / Gemini BYOK) **AND** a real client/server visual color+texture+keyword multimodal fallback engine so every sample and uploaded photo works reliably offline/without API keys!

2. **Module 2: SurplusRoute — Real-Time Perishable Surplus Matching & Routing Optimizer**:
   - Restaurants, campus cafeterias, and groceries post expiring surplus food/materials (quantity, expiry countdown, perishability score, geo-coordinates, dietary/handling tags).
   - **Real Algorithmic Dispatch Optimizer (Python/TS)**: Computes urgency-weighted bipartite matching & multi-stop pickup route ordering (`expiry urgency × mass / distance`) to connect donors with nearby food banks, shelters, and community fridges before spoilage.
   - Interactive Map / Route Canvas visualization showing donors, recipients, live optimized pickup routes, and estimated spoilage prevented.

3. **Module 3: Verified Impact & Carbon Ledger Dashboard**:
   - Tracks total kg diverted from landfill, estimated CO2e avoided (using EPA WARM emission factors transparently documented in code!), meals rescued, and sorting accuracy leaderboard.

4. **Stack, Tests & Submission Kit**:
   - Clean FastAPI (Python) + SQLite backend + modern React/TypeScript/Vite/Tailwind frontend (with crisp eco-engineering aesthetic).
   - Full `pytest` test suite (covering matching/routing optimizer, WARM CO2 calculations, classifier API, CRUD flows) + `npm run build` — ALL MUST PASS!
   - `README.md` with architecture & EPA WARM methodology, `DEMO_SCRIPT.md` (strictly 2-3 min video script as required by Arbiter Hacks!), MIT `LICENSE`.
