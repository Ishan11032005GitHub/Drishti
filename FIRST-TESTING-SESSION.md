# Drishti — First Testing Session

## Start

1. Run `START-JEEVANITI.cmd`.
2. Open `http://localhost:8081` in current Chrome or Edge.
3. Press `Ctrl + F5` once. The page must load client version `5.11.0`.

## Ten-minute smoke test

1. Create a new consultation and confirm every previous birth field is empty.
2. Enter a known birth profile and calculate the Kundli.
3. Confirm Lagna, Moon, Nakshatra, Mahadasha and `16/16` divisional charts appear.
4. Open and download one divisional chart, the Moon chart and the Sun chart.
5. Ask a normal career question. The answer must not show internal headings such as “Answer”, “Chart basis” or “Caution”.
6. State one deliberately wrong astrological claim. Drishti should correct it rather than agree automatically.
7. Ask about Rahu in December 2026. It should use calculated date snapshots and remain focused on Rahu.
8. Ask a follow-up without repeating the subject. The answer should retain the consultation context.
9. Start voice mode, speak a complete question, interrupt the reply naturally, and say “stop”. Playback should stop immediately.
10. Choose **Clear private data**. All personal details, chart summaries and consultation history should disappear from the screen.

## Pass criteria

- No calculation-recovery loop or blank response.
- No invented degree, transit date, Dasha or chart placement.
- No unrelated fertility, medical, legal or financial prediction.
- No repeated generic slow-planet answer when a specific planet was asked about.
- A new consultation contains no data from the previous native.
- Voice conversation does not appear in written chat history.
- Browser console and server terminal show no uncaught error.

## Known environment status

- Gemini semantic reasoning: connected.
- Deterministic chart and transit engine: connected.
- PostgreSQL, Redis and object storage: not connected in local-only mode.
- Browser speech quality depends on voices installed in Windows/Chrome/Edge.
- Existing restored messages retain their original text; use a new consultation to evaluate the current response engine.

## Feedback to capture

For every failed or weak answer, record:

- Exact question and previous two turns
- Expected behavior
- Actual answer
- Birth profile used
- Written or voice mode
- Screenshot and approximate time
- Whether the issue repeated after `Ctrl + F5`
