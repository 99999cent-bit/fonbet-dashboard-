# Chat V3.19 — separately audited historical coverage candidate

Fonbet SSIS currently provides only the current season. A research model adds previous-season OpenFootball results from the same five top-level leagues. Explicit league-scoped English aliases are fixed; no fuzzy matching or identity inference from target scores. Current OpenFootball is used for score/identity reconciliation only. At least five exact past matching fixtures, no conflicting matched scores, no reversed fixtures, no ambiguous team IDs, no same-day/future scores. The earlier capture provides all 705 actual completed SSIS fixtures across five leagues; repeat retrospective, not new prospective evidence. Predictions sealed before joining labels.

| Cohort | Correct | Accuracy | Coverage (all 705) | Brier | Log loss |
|---|---:|---:|---:|---:|---:|
| Direct SSIS | 157/303 | 51.82% | 42.98% | .201059 | 1.009098 |
| Expanded history | 285/561 | 50.80% | 79.57% | .197933 | .996326 |
| Exact paired cohort, direct | 157/303 | 51.82% | — | .201059 | 1.009098 |
| Exact paired cohort, expanded | 154/303 | 50.83% | — | .200683 | 1.007999 |
| 258 additional previously unsupported fixtures | 131/258 | 50.78% | — | .194703 | .982616 |

144 fixtures still lack an eligible model. The expanded model corrects none of 132 actual draws. It is not a proven accuracy improvement, so the primary predictions and models remain unchanged. V3.19 records a separate pre-match research-only journal on the device, with exact direct SSIS probability reference when available, before kickoff. All suitable events observed in the active feed are registered even when no prediction can be made; coverage is explicitly captured/observed, not whole-world fixture coverage. No paper or actual wagers in this journal, no automated promotion, no historical backfill. Existing source-specific learning unchanged. The prospective 80% target remains unconfirmed.

[JSON report](../data/chat-v319-hybrid-report.json) · [all 705 fixture results CSV](../data/chat-v319-hybrid-results.csv) · [pre-reveal prediction seal](../data/chat-v319-hybrid-sealed.json). Reproduce with `scripts/chat-v319-hybrid-ssis.cjs prepare RAW RUN`, `predict RUN/blind RUN/sealed.json OPENFOOTBALL_DIR`, then `reveal RUN/sealed.json RUN/truth.json RUN/report.json`. Historical archive snapshots are identified by their SHA256 in the seal.
