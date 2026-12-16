# Chat V3.5 / Chat Bridge 0.11.1

- Preserves V3.4 stability fixes and local storage schema.
- Date/team/source identity validation; scores from overlapping archival records cross-checked before recommendations.
- Team win/draw/loss counts and date intervals exposed even when no pick is available.
- Match-weighted Brier and unique match counts supplement the existing prediction-level diagnostics. No unvalidated automatic calibration.
- Event identity, current market snapshot and blocked status checked again before result generation; express legs revalidated after optional critic.
- Bridge distinguishes all recognized market headings from the target section, coalesces scroll redraws, ignores its own mutations and clears target on external DOM changes. Manual confirmation remains required.

## Checks

Run offline: `node tests/chat-v34-regression.cjs`, `node tests/chat-v35-regression.cjs`, `node tests/chat-bridge-v0111.cjs`. 45 checks plus one separately mocked failure-path scenario passed in development. Historical comparison: 1,105 English/German league matches, see `tests/chat-v35-shrinkage-results.json`; both shrinkage alternatives were rejected; no change to the tested goal distribution. This is a repeat comparison on known historical data, not a prospective evaluation. Android browser/Tampermonkey, live APIs, new-season coverage and forecasting accuracy have not been independently verified. xG, quantified lineups, cross-league cup modelling and prospective calibration remain open.
