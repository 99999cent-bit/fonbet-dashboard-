# Chat V3.6 / Chat Bridge 0.11.2

## Changes
- Historical data freshness checks: 45 days for last team match, 35 for last league match. Fresh competing archives take precedence. Stale data is disclosed; no automatic recommendation from stale inputs.
- Added mappings for English League One/Two, Spanish Segunda, Italian Serie B, French Ligue 2, Austrian Bundesliga, Belgian Pro League, Scottish Premiership, Greek Super League and Turkish Süper Lig. OpenFootball availability varies by season; the examined 2026/27 archive is incomplete.
- Optional API-Football key: strict fixture matching, league result archive (current/previous seasons), at most six past fixture xG requests, paired xG/xGA and actual goals, lineup completeness and injury record counts. No xG/injury/tactical probability adjustment has been validated. Cup/interleague and unverified formats remain preview-only; extra-time scores excluded.
- Prospective 1X2 evaluation including no-pick reports, first pre-match forecast per event, official Fonbet result only. Chronological temperature calibration candidate tested on 200+ earlier verified matches and two 50-match holdout blocks; no automatic adjustment until independently validated.
- Bridge 0.11.2 excludes corners/cards/shots from goal-total and handicap matching. No automatic bets.

## Validation
See tests/chat-v36-regression.cjs, tests/chat-v36-extra.cjs and tests/chat-v36-2026-27-results.json. Historical test: 170 of 233 completed matches in 5 leagues; 63 excluded for insufficient historical data. Latest available result in these archive snapshots: 2026-09-20. This does not establish profitability or live accuracy. Real API credentials and live Android/Tampermonkey DOM unavailable for verification; automated tests use synthetic inputs. Existing storage schema remains backward compatible (optional evaluation/verifiedAt fields only).

API documentation: https://www.api-football.com/documentation-v3
OpenFootball: https://github.com/openfootball/football.json
