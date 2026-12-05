# JEEVANITI Intelligence Repository Audit

Audit date: 1 December 2026

## Executive finding

The repository is a functional local consultation application, not yet a production astrology platform. Its strongest working assets are the supplied Jeevaniti domain knowledge, all twelve Raashi scenarios, privacy-preserving browser storage, a responsive consultation UI, safety routing, and a Swiss Ephemeris-backed D1 chart calculation. The first engineering phase has separated deterministic astrology logic from HTTP delivery and added a versioned chart contract and regression suite. Requirements such as all sixteen Vargas, transits, Yogas, strengths, matching, Panchang, production RAG, authentication and observability remain planned and are not represented as complete.

## Current architecture

- `index.html` and `styles.css`: responsive single-page consultation interface.
- `app.js`: profile capture, browser persistence, intent classification, multi-turn state, safety routing, response composition, chart evidence and export.
- `knowledge.js`: ten life-domain modules, twelve Raashi profiles and conservative remedies derived from the supplied material.
- `server.js`: static delivery and versioned JSON endpoints.
- `src/astrology/chart-engine.js`: deterministic Swiss Ephemeris D1 calculation.
- `src/astrology/vimshottari.js`: Mahadasha, Antardasha and Pratyantardasha hierarchy.
- `src/astrology/derived-facts.js`: deterministic lordships, conjunction candidates, classical Graha aspects, retrogression, combustion and basic sign dignity.
- `src/contracts/chart-contract.js`: birth-input validation and chart schema guard.
- `src/config/features.js`: explicit availability flags for phased delivery.

## Preserved working functionality

- Local profile and consultation memory with user-controlled deletion.
- English/Hinglish-compatible free-text input and ten-domain routing.
- Raashi-aware contextual retrieval without presenting Raashi alone as a complete Kundli.
- Calculated Lahiri sidereal Lagna, Graha positions, whole-sign houses, Moon sign, Nakshatra and Pada.
- Safety boundaries and non-guaranteed language.
- Responsive layout, conversation restoration and text export.
- Reference-chart regression: 11 March 2005, 19:20 IST, Raipur produces Kanya Lagna near 13.95 degrees, Meena Moon, Uttara Bhadrapada Pada 3 and Mercury Mahadasha on the audit date.

## Technical debt and risks

1. `app.js` remains a large browser module with layered function reassignment. It should be decomposed after behavior-level UI tests protect it.
2. The consultation response composer is a deterministic expert-system template, not a full hybrid RAG pipeline or LLM reasoning service. Source-level citations and reranking are absent.
3. The city table is deliberately small. Production geocoding, timezone history and daylight-saving resolution are required for global accuracy.
4. D1 calculations have one reference regression but need a larger independently verified golden-chart dataset, edge cases and cross-engine tolerances.
5. Derived facts currently cover foundational rules only. Combustion conventions, Graha Drishti, relationships and dignity rules require versioned school-specific policies before expansion.
6. Browser `localStorage` is private to the device but is neither encrypted nor authenticated. It is appropriate for the local build, not a production account system.
7. There is no database, role model, audit log, consent ledger, rate limiting, CSRF strategy or deployment hardening.
8. The `astrosk-wasm` package uses Swiss Ephemeris and is AGPL-licensed. Commercial distribution requires a legal/licensing decision before production deployment.
9. `astronomy-engine` remains installed but is no longer used by the chart engine; remove it only after checking all release and licensing requirements.

## Feature-gap summary

| Capability | Current state | Gap |
|---|---|---|
| D1 natal chart | Implemented, regression tested | Expand golden vectors and timezone handling |
| Vimshottari | Three active levels implemented | Full period timelines and boundary vectors |
| Derived planetary facts | Foundation implemented | Versioned relationships, nuanced combustion/dignities |
| Divisional charts | Not implemented | Validated D2-D60 rule set for the requested sixteen |
| Transits | Not implemented | Historical/current/future engine and event indexing |
| Yoga/Dosha | Not implemented | Rule provenance, exceptions and cancellations |
| Strength systems | Not implemented | Shadbala, Bhavabala, Ashtakavarga, Jaimini Karakas |
| Matching | Not implemented | Profiles, Ashtakoota and compatibility synthesis |
| Panchang/Muhurta | Not implemented | Location-aware Tithi, Vara, Nakshatra, Yoga, Karana |
| Annual/Prashna | Not implemented | Separate validated schemas and workflows |
| Hybrid RAG | Basic local retrieval only | Chunk metadata, citations, filtering, reranking, evaluation |
| Languages | English/Hinglish input tolerance | Hindi UI/content and evaluated multilingual generation |
| Production platform | Not implemented | Auth, encrypted persistence, admin, analytics, security and observability |

## Recommended architecture direction

Keep astronomical calculations deterministic and isolated behind versioned contracts. Add each traditional rule family as a separately versioned package with provenance and golden tests. Build interpretation as an evidence graph that distinguishes calculated facts, retrieved traditional rules, conflict resolution and practical guidance. Keep the language layer downstream from validated evidence so it cannot invent chart data.
