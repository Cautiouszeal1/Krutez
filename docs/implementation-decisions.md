# Implementation decisions

Deviations from the MVP blueprint and choices it left open. Each says whether owner approval is needed.

## 1. `flow.js` is a classic script, not an ES module

**What:** the accounting code is a plain script that sets `self.KF` in the browser and `module.exports` in Node.
**Why:** the site loads every script as a classic script, and tests run with plain `node`. One file serves both without a build step.
**Trade-off:** one more global name (`KF`). **Approval:** not needed.

## 2. Change is estimated from clues, and labelled as an estimate

**What:** besides the existing same-address rule, two-output transactions use address type and round amounts, and peel chains use "spent again soon after".
**Why:** without this, most large transfers are overstated, sometimes by 100 times. The blueprint allows an estimated transfer when the method is defensible; these are the standard clues used by block explorers, and each estimate is shown as "About" with the reason.
**Trade-off:** an estimate can be wrong. Disagreeing clues give no guess, so the site errs towards "Up to". **Approval:** not needed, but the owner may prefer to show only certain figures; that is a one-line change.

## 3. Amounts under 100 BTC are labelled "Up to"

**What:** these are never fetched in full, so their change is unknown.
**Why:** they were shown as if exact. **Trade-off:** many feed rows now start with "Up to". Fetching each would multiply requests to the free provider. **Approval:** not needed.

## 4. No dashboard, Redis or API changes in this phase

**What:** Phase 1 fixes accounting only.
**Why:** the blueprint puts data correctness before analytics, and the owner asked to review the numbers before the rest is built.
