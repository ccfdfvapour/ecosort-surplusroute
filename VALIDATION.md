# Validation record

Verified locally on **2026-12-02**, Windows, Python **3.10.9**, Node **24.20.0**, npm **11.19.0**.

| Check | Result |
| --- | --- |
| `.venv/Scripts/python.exe -m pytest --cov=backend.app --cov-report=term-missing -q` | **138 passed**, no warnings or errors; **99%** total statement coverage (509 / 516 statements) |
| `npm run build` from repository root | **Passed**; strict TypeScript and Vite production build; zero errors or warnings |
| `npm --prefix frontend ci` | **Passed** from the committed lockfile |
| `npm --prefix frontend audit --omit=dev` | **0 vulnerabilities** reported |
| `.venv/Scripts/python.exe -m pip check` | **No broken requirements found** |
| Production assets and API in the same FastAPI server | **Passed** at `http://127.0.0.1:8765` |

## Browser QA

Used the Playwright CLI with Chromium against the real production build, not a static mockup.

- Desktop, **1440 px**: loaded all three tabs, real bundled sample photographs, working map, normal console with **0 errors and 0 warnings**.
- Photo sorter: selected cardboard, analyzed actual bytes, displayed paper classification and preparation; switched to China 4-Bin and reanalyzed; recorded a correct reference challenge. Uploaded a metal-can photograph through the real file chooser, supplied its description and received the metal result.
- Offline fallback: deliberately aborted only `/api/classify`; the app successfully ran **browser multimodal** analysis and displayed the correct paper result. Chromium logged the one expected aborted network request. No uncaught application error occurred. Removed the interception afterward.
- SurplusRoute: created **Demo Cafe** through the donor form; posted 20 kg of vegetable lunches with vegan/chilled tags. Created **Demo Shelter** through the recipient form, including vegetarian requirements. Both appeared in the network.
- Dispatch: optimized real posts, displayed multi-stop pickup/delivery ordering, mass, distance and elapsed ETA. Confirmed all stops for a demo route; checked its persisted receipt via `/api/impact`.
- Impact: inspected receipt, totals, learning leaderboard and expanded methodology. The QA route recorded **62.543 kg** total diversion, **27.857 kg** estimated CO₂e and **101.1 meal equivalents**, including material mass without meal/carbon credit. These are fictional, operator-attested demo events.
- Mobile, **390×844**: checked SurplusRoute, sorter and impact. Fixed receipt-grid overflow, then verified `document.documentElement.scrollWidth === innerWidth === 390` on all three views, including expanded impact methodology.

Screenshots of the desktop views are in [docs/screenshots](docs/screenshots). Additional local mobile QA captures are generated under ignored `output/playwright/`.

## Scope and limits

Vision-provider request construction, response handling, schema failures, credential hygiene and fallback were verified with **mocked HTTP transports**. No paid live provider call was made. Docker is not installed on this host, so the multi-stage Dockerfile was supplied but **image build/container execution was not verified here**. The application itself was built and run natively with the same backend and frontend sources.

Test databases and browser QA data are separate from the default application database. The ledger reflects delivery attestations and modeled estimates, not independently verified field outcomes or carbon offsets.
