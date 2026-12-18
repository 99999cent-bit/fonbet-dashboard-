# Chat V3.18: venue-specific mathematical challenger (shadow only)
 
Regularized Poisson attack and defence with separate home/away deviations. All inputs are strictly earlier completed league matches; shrinkage prevents overfitting small venue samples. We evaluated 7 independent variants (raw venue, multiclass and conditional draw/decisive-outcome logistic models with three regularization strengths) at 5 blend weights. Logistic candidates trained on 2022/23–2023/24 (3,232 fixtures); model/weight chosen only on 2024/25 (1,601). Raw 10% venue blend selected. No AI calls or odds. Sealed predictions before revealing respective held-out labels. These are repeated retrospective cohorts, not fresh or independent prospective proof.

| Source/cohort | Eligible | Previous | Venue blend | Brier previous → candidate | Log loss previous → candidate |
|---|---:|---:|---:|---:|---:|
| OpenFootball 2025/26 | 1,496 | 827 (55.28%) | 832 (55.61%) | .193381 → .193400 | .976759 → .976898 |
| OpenFootball 2026/27 | 133 | 68 (51.13%) | 68 (51.13%) | .194291 → .194023 | .981245 → .980155 |
| Fonbet SSIS, repeat 2026/27 | 303/705 | 157 (51.82%) | 158 (52.15%) | .201059 → .201062 | 1.009098 → 1.009319 |

No convincing improvement, no promotion. Missing candidate never changes the original forecast. No numeric lineup/xG adjustment without date-stamped inputs. Prospective journals retain the exact original official prediction and new challenger (only at initial capture); previous stored predictions are never backfilled. Reports compare same matches, independent by source, with chronological blocks of 100. Shadow comparison uses the actual published probability vector after existing calibration as reference; historical comparison uses the raw model. Candidate cannot self-activate; review prospective evidence independently before promotion. Existing verified adaptive learning and rollback remain unchanged. The 80% prospective target is unconfirmed; zero historical matches count toward that target.

See [JSON report](../data/chat-v318-venue-report.json) (selection grid, seals, coverage, metrics). Reproduce with `scripts/chat-venue-collect.cjs` and `scripts/chat-venue-train.py` using the previous immutable historical cohorts, and `scripts/chat-v318-venue-ssis.cjs` against the masked V3.17 Fonbet archive.
