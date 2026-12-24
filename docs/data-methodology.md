# Data methodology

How Krutez turns Bitcoin transactions into the numbers on the site. The code is `flow.js`; the tests are `test/flow.js`.

## Units

All amounts are whole satoshis (1 BTC = 100,000,000 sats). Bitcoin's whole supply is about 2.1 × 10^15 sats, well inside JavaScript's exact integer range (9 × 10^15), so plain integers are exact. A value that is not a non-negative safe integer is refused, not rounded. BTC is only calculated for display.

## A Bitcoin transaction has no single sender or recipient

It spends one or more earlier outputs (inputs) and creates new outputs. The sender usually pays one output and sends the rest back to itself as **change**. Batches pay many people at once. So "the amount of a transaction" can mean different things. Krutez shows these:

| Metric | Formula | Label on the site |
|---|---|---|
| Output total | sum of all outputs | "Up to X BTC" when nothing better is known |
| Fee | sum of inputs − sum of outputs, only when every input value is known | "Unknown" never guessed |
| Payment (sent) | output total − outputs judged to be change | "X BTC" (certain) or "About X BTC" (estimated) |

## Which outputs count as change

Rules are applied in this order. The first that gives an answer wins.

1. **Sent back to a paying address** (certain). An output whose address also paid into the transaction. Method `address`, shown without a prefix.
2. **Two clues agree** (estimate). Only for transactions with exactly two outputs that have an address (OP_RETURN data outputs are ignored):
   - *Address type:* when every input uses the same address type and exactly one output uses it too, that output is likely change.
   - *Round amount:* when exactly one output is a whole multiple of 0.01 BTC, it is likely the payment and the other is change.
   If one clue fires, or both fire and point to the same output, that output is change. If they point to different outputs, there is no guess. Method `estimate`, shown as "About".
3. **Spent again soon after** (estimate). If a transaction whose change is still unknown has exactly two outputs, and a later transaction in the feed spends one of them, that one was very likely change (a peel chain). The earlier amount is corrected. Method `estimate`, shown as "About".
4. **Otherwise** the change is unknown and the output total is shown as "Up to".

If every output went back to paying addresses, the payment is 0 (method `self`) and the transaction leaves the feed.

## Limits

- Rules 2 and 3 are well-known clues, not proof. They can be wrong, for example when a payment happens to be a non-round amount to an address of the same type. That is why they are labelled "About".
- Transactions with more than two outputs (batches, exchange withdrawals, CoinJoins) get no guess unless rule 1 applies.
- Rule 3 only sees transactions that are both in the browser's recent feed (up to a few thousand). So that alerts use the corrected amount, an alert for a transaction of 100 BTC or more whose change is unknown waits 45 seconds (`HOLD` in `app.js`) and then checks the amount again. A correction that arrives later than that updates the feed but not an alert already sent.
- Under 100 BTC, transactions are not fetched in full, so they always show the output total as "Up to".
- Big transfers are often exchanges moving their own coins. Krutez has no reliable labels for exchanges and does not claim any.

## Deduplication

A transaction is identified by its txid and stored once. Seeing it again in the mempool and then in a block only updates its status. Feeding the same transaction to the peel-chain rule twice changes nothing (tested).

## Sources

mempool.space, with Blockstream as a fallback. Price is from one source (Coinbase or mempool.space) and is labelled "From one source" on the dashboard.
