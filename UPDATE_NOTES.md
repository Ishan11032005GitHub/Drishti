# Update and validation notes
These are partial source fixes, not production-certified releases.
- Vedic: saved-profile Kundli request, timeout, missing-field list, speech completion watchdog, natal-reference rectangular transit, fresh login and local history clearing on logout. Existing guest history is not imported automatically.
- Western: request timeout, conversation context, natal cusps, current transit natal-house mapping, concise language prompt. Historical transit selection and shared accounts remain incomplete.
- Landing: redirects guests to Vedic by default; removes fake account registration.
- VOX: resume suspended audio, initial jitter buffer, scheduling error logging, discard interrupted packet audio. Root cause of long-response cutoff not confirmed.
- Both chat pages: cross-site mode links and CSS changes.
Validation: all three JavaScript check scripts passed; Vedic tests 78/101 passed, Western 8/13 passed (missing ephemeris dependency); VOX build blocked by missing dependencies. No live browser, database, Gemini or Render verification. Shared authentication, dedicated login, full private history isolation, recommendation link verification, and complete acceptance testing remain unfinished. Do not deploy as a verified release. Install dependencies and run tests locally first.
