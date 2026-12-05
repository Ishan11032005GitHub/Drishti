# Prioritized Implementation Backlog

Status date: 1 December 2026. Status values are `Implemented`, `In progress`, or `Planned`. A capability is not `Implemented` until its acceptance tests pass.

## P0 — Calculation and contract foundation — Implemented

Description: Separate the D1 engine from HTTP delivery; validate birth input; version the chart and rule contracts; expose health and feature endpoints; preserve the existing UI contract.

Dependencies: Swiss Ephemeris WASM, Lahiri ayanamsa policy, whole-sign house policy.

Acceptance criteria: deterministic D1 output; structured validation errors; explicit coordinates override city lookup; no internal source or dependency folders served publicly; old UI can still read `mahadasha` and `placements`.

Required tests: verified Raipur golden chart, input validation, coordinate resolution, schema shape, syntax checks.

## P1 — Vimshottari hierarchy and foundational derived facts — Implemented

Description: Calculate active Mahadasha, Antardasha and Pratyantardasha; expose sign lordships, Graha aspects, conjunction candidates, motion, combustion and basic sign dignity as structured facts.

Dependencies: P0 and a versioned convention policy.

Acceptance criteria: active subperiods are nested and follow canonical order; all nine Grahas have typed derived facts; houses remain within 1–12.

Required tests: canonical Dasha sequence, nested boundaries, deterministic derived-fact shape and reference-chart assertions.

Scope note: this is a foundation, not a claim of complete relationship, aspect, dignity or strength analysis.

## P2 — Accuracy expansion: Vargas and transits — In progress

Description: Add the requested sixteen classical divisional charts behind feature flags, then historical/current/future transit snapshots and event searches.

Implemented slice: all sixteen Shodashavarga sign and house mappings are returned by the chart API under rules version `parashara-shodashavarga-1.0.0`; the UI renders personalized North Indian chart images and supports PNG downloads. Date/time-selectable Swiss Ephemeris transit snapshots now render as animated rectangular and circular charts with motion controls and PNG downloads. Boundary and structural tests cover all chart outputs. Historical event search, transit-to-natal aspect analysis and a larger independent golden-chart validation set remain planned, so P2 is not marked complete.

Dependencies: independently sourced rule specifications, timezone-history provider, golden charts from trusted software and licensing review.

Acceptance criteria: each Varga has a named/versioned mapping rule; boundary degrees have explicit behavior; transit calculations accept a UTC instant and location; outputs cite rule and engine versions.

Required tests: table-driven sign-boundary cases for every Varga, at least 25 independently verified natal charts, retrograde/station cases and transit golden vectors.

## P3 — Traditional rules and strength systems — Planned

Description: Yoga/Dosha detection with cancellations and mitigation; Shadbala, Bhavabala, Ashtakavarga, Jaimini Karakas and planetary relationships.

Dependencies: P2, versioned source corpus, conflict-resolution policy.

Acceptance criteria: every detection includes supporting placements, satisfied clauses, failed exceptions and source metadata; numerical systems expose intermediate values and units.

Required tests: positive, negative, cancellation and boundary cases for each rule; published worked examples; property tests for totals and ranges.

## P4 — Product modules — Planned

Description: Multiple birth profiles; Ashtakoota and compatibility; Panchang, Muhurta and festival calendars; personalized timelines; annual horoscope and Prashna Kundli; optional remedies.

Dependencies: P2–P3, profile schema, calendar source policy and consent model.

Acceptance criteria: profile isolation; explainable compatibility components; location/date-sensitive Panchang; Prashna never reuses natal data silently; remedies are optional, proportionate and safety filtered.

Required tests: Ashtakoota worked examples, location/date calendar vectors, profile-access tests and safety evaluations.

## P5 — Evidence-led consultation and experience — Planned

Description: Hybrid RAG with attributed sources, structured-rule filtering and reranking; cross-domain memory; English, Hindi and Hinglish; interactive Kundli charts, dashboards, detailed reports and notifications.

Dependencies: curated licensed corpus, P2–P4 APIs, evaluation dataset and notification consent.

Acceptance criteria: every personalized answer separates calculated facts, traditional interpretation and practical guidance; no unsupported planetary claim; citations resolve to stored source metadata; language quality meets evaluation thresholds.

Required tests: retrieval recall/precision set, groundedness and citation checks, adversarial fabrication tests, multilingual human evaluation, accessibility and visual regression tests.

## P6 — Production platform — In progress

Description: Authentication, encrypted profiles, granular privacy controls, administration, analytics, deployment pipelines, observability, backups and security hardening.

Implemented slice: PostgreSQL/pgvector schema and migrations; encrypted birth-profile repository; Redis rate limiting and token revocation; encrypted S3-compatible report storage; scrypt authentication; role-protected administration and audit APIs; consent records; account deletion; non-root Docker image; dependency health checks; Compose deployment; secure browser account synchronization. External TLS termination, managed secrets, production backup automation/restore drills, metrics/tracing, CI/CD and independent penetration/load testing remain deployment-operator work, so P6 is not marked complete.

Dependencies: privacy/legal requirements, hosting choice, secrets and data-retention policy, Swiss Ephemeris licensing decision.

Acceptance criteria: least-privilege access, consent and deletion workflows, encryption in transit and at rest, audit trails, rate limiting, disaster recovery objectives and monitored service-level indicators.

Required tests: unit/integration/end-to-end suites, authorization matrix, dependency and secret scanning, SAST/DAST, load tests, backup restoration and incident drills.

## Next implementation slice

P2 should begin with a written Varga convention specification and D9 Navamsha only. It must be compared against independently verified charts before the remaining Vargas reuse its architecture. This intentionally limits risk and avoids presenting unvalidated traditional calculations as complete.
