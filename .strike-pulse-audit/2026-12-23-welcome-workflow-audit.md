# Welcome workflow tail-preservation audit — 2026-12-23

## Confirmed defect

The main-branch workflow `.github/workflows/welcome-only-fix.yml` reads root `strike-pulse.js`, splits at the welcome marker, and writes `prefix + block`. The current root file contains multiple functional modules after the welcome block, including the global API loader, trade-setup analysis and Market Intelligence loader. If the workflow ever completes successfully, its current implementation removes those modules.

Recent runs of this workflow failed, so no successful destructive rewrite was observed in the inspected run history. This is a latent automation defect, not evidence that production code was already deleted.

## Narrow correction

The workflow now locates the explicit global-loader boundary, refuses to write if either boundary is missing, and preserves the entire suffix after the welcome block. It still replaces only the welcome section.

## Validation

A Node test fixture checks that the suffix modules remain, verifies the workflow uses the boundary and suffix, and checks that a missing boundary fails closed. A dedicated workflow runs this test. CI result is pending.

## Scope

Only the welcome automation workflow is changed at runtime. Audit tests/report are under `.strike-pulse-audit/`. No production source, page, theme, CSS, market data, secrets, or environment variables were changed.
