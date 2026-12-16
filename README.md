# Drishti

*Kundli se Zodiac tak, sab ek nazar mein.*

A responsive astrology intelligence platform with a validated Jyotish calculation foundation, human-style consultations and production-ready encrypted persistence. Existing internal storage identifiers retain their legacy names for safe migration.

## Start

Double-click `START-JEEVANITI.cmd`, then visit `http://localhost:8081`. Alternatively, run `npm start`. The Node server is required for personal Kundli calculation; the old `python -m http.server` command on port 8080 serves only the interface and cannot calculate a chart.

## AI technologies used

1. **Semantic consultation planning** - a server-side language model interprets the complete utterance, recent conversation and personal context instead of routing from isolated keywords.
2. **Grounded response generation** - the model receives deterministic chart, Dasha, divisional-chart and transit facts and must select only the evidence relevant to the actual question.
3. **Multi-turn conversation state** - topic depth, current domain and up to 40 recent turns are retained locally so replies progress instead of restarting.
4. **Structured response planning** - responses are assembled from the concern, relevant Bhavas, uncertainty boundary, next diagnostic question, practical action and suitable low-risk Upay.
5. **Raashi-aware contextual retrieval** - all 12 Raashi profiles add a strength and caution lens without treating Moon sign as a complete Kundli.
6. **Safety classification and routing** - urgent medical and self-harm language bypasses astrology and routes the user toward immediate real-world support.
7. **Explainable recommendations** - the app states the houses, lords, Dasha, divisional-chart or transit evidence that a full reading would need.
8. **Privacy-preserving local memory** - profile and consultation state remain in browser storage and can be cleared by the user.
9. **Astronomical birth-chart calculation** - Swiss Ephemeris WASM calculates Lahiri sidereal positions, whole-sign houses, Lagna, Nakshatra and a three-level Vimshottari hierarchy.

The deterministic calculation engine remains authoritative for chart facts. Drishti uses Swiss Ephemeris with Nirayana sidereal positions, Lahiri/Chitrapaksha ayanamsha, whole-sign Rashi houses, encoded Parashari aspects and Vimshottari Dasha; the language model cannot replace or alter calculated values. Requested transit periods use server-side ephemeris searches for sign ingresses/re-entries, direct/retrograde stations, natal conjunctions and optionally requested Nakshatra transitions. Crossings are refined by bisection and returned with local timestamps, Lagna/Moon/Sun reference houses and active Dasha periods. The engine supports date ranges up to five years; current snapshots use the server clock. A post-generation validator checks chart and transit claims, retries a rejected draft once and falls back to a calculation-backed limitation when claims remain unsupported. Corrections trigger a fresh calculation.

The calculation response explicitly reports whole-sign Rashi houses; Bhava Chalit is not currently calculated. Encoded dignity rules include exaltation, debilitation, own signs and Moolatrikona ranges. Functional roles expose house lordships without reducing them to a universal benefic/malefic label. Yoga evaluation is deliberately limited to the named Viparita Raja Yoga rules and cancellation candidates in the code; it is not an exhaustive classical-yoga engine. Divisional-chart placement formulas and dasha conventions still require independent golden-chart validation. Jyotish interpretation remains traditional and is not a scientifically established prediction method.

## Enable semantic reasoning locally

Create `.env.local` beside `server.js`:

```text
GEMINI_API_KEY=your-server-side-gemini-key
GEMINI_MODEL=gemini-3.8-flash
```

Restart `START-JEEVANITI.cmd`. The key is read only by the Node server and is excluded from Git. Without it, Drishti reports that semantic reasoning is unavailable instead of pretending keyword classification is human-like understanding.

## Elite functionality

- Guided birth profile and all 12 Raashis
- Ten consultation domains with progressive follow-up stages
- Context-aware, non-repeating multi-turn answers
- Responsible remedy selection; no unverified gemstones or costly rituals
- Calculated sidereal planets, Lagna, whole-sign houses, Nakshatra, dignity, lordships, aspects, exchanges and Vimshottari periods
- Sixteen calculated Parāśari divisional charts in a North Indian visual layout with PNG download
- Date/time-selectable transit explorer with animated rectangular and circular charts, pause controls and PNG downloads
- Light/dark themes, city-based birthplace selection and optional Lagna/Sun/Moon selectors
- English, Hindi, Hinglish and regional-language consultation preferences
- Human-astrologer handoff brief with copy and download controls; nothing is sent automatically
- Complete private-data reset returning the interface to its first-use state
- ChatGPT-style local consultation history with independent sessions, automatic titles, switching, renaming and deletion
- Viewport-anchored chat composer with inline voice control, gradual replies, and distinct system notices
- Optional name and phone prompt offered after the conversation begins
- Niche-question evidence routing that identifies the relevant Varga, houses, signs, lords, occupants, Dasha and saved transit triggers
- Chandra Lagna and Surya Lagna reference charts alongside the sixteen Vargas
- Per-planet transit impact cards referenced from both natal Lagna and natal Moon
- Event-based transit timelines for sign ingresses/re-entries, planetary stations, natal conjunctions and Dasha transitions
- Expandable consultation evidence for D1, relevant Vargas, active Dashas, transit events, encoded combinations and calculation limitations
- Post-generation validation and one controlled regeneration when a response makes unsupported chart claims
- Structured debility-cancellation candidates, sign exchanges and Viparita Yoga formation/modifier evidence
- Long local consultation memory with challenge handling, Dasha hierarchy, retrospective event checks and concise modes
- Session restoration after refresh
- Downloadable plain-text consultation summary
- One-click private-data clearing
- Responsive desktop and mobile interface
- Accessible labels, keyboard-friendly controls and live chat updates
- In-app AI architecture explanation
- Deterministic chart calculation works locally; semantic consultation requires a server-side model API key and internet access

## Render deployment

For the easiest managed deployment, use the included Render Blueprint. See [Render deployment](docs/RENDER_DEPLOYMENT.md).

## Production integration boundary

For commercial production, complete the Swiss Ephemeris licensing review, expand independently verified golden charts, and independently audit divisional-chart formulas, dignity conventions, combustion thresholds and every implemented yoga rule. The current transit event engine uses Swiss Ephemeris samples with root-refined events but still needs a broader external event-time comparison suite before commercial ephemeris certification. Semantic generation remains downstream from calculated chart data and post-generation claim validation.

## Engineering commands

- `npm start` - run the application on port 8081.
- `npm test` - run deterministic calculation and contract regression tests.
- `npm run check` - syntax-check server and browser JavaScript.

See `docs/REPOSITORY_AUDIT.md`, `docs/IMPLEMENTATION_BACKLOG.md` and `docs/API.md` for verified status and next phases.

## Files

- `index.html` - application shell and dialogs
- `styles.css` - responsive visual system
- `knowledge.js` - local Jyotish retrieval corpus
- `app.js` - classifier, retriever, conversation engine, safety router and export tools
- `server.js` - local HTTP and versioned API delivery
- `src/astrology/` - deterministic chart, Dasha and derived-fact modules
- `src/contracts/` - validated chart API contract
- `tests/` - calculation and contract regression tests
