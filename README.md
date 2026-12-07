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

The deterministic calculation engine remains authoritative for chart facts. Drishti uses Nirayana sidereal positions with Lahiri/Chitrapaksha ayanamsha, whole-sign Rashi houses, backend Parashari aspects and Vimshottari Dasha; the language model cannot replace or alter calculated values. Transit questions retrieve ephemeris snapshots daily for a requested month and weekly for a requested year. These samples help check sign changes and motion but are not exact ingress or station-event times; Drishti must disclose when sampling cannot verify a requested event sequence. Corrections to chart positions and transit dates trigger a fresh calculation. General conversation does not require birth details; they are requested only for explicit Kundli generation or a personalized calculation that needs them.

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
- Calculated sidereal planets, Lagna, houses, Moon sign, Nakshatra and current Mahadasha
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

For commercial production, complete the Swiss Ephemeris licensing review, expand independently verified golden charts, and add audited divisional-chart and transit calculations. Semantic generation remains downstream from calculated chart data and validated safety rules.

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
