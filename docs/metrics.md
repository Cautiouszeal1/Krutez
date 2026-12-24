# What every Krutez number means

All amounts are integer satoshis on the server (1 BTC = 100,000,000 satoshis), sent to the page as decimal strings and converted with whole-number maths. Code: `api/_lib/btc.js`. Tests: `test/btc.js`.

## Identity

- A transaction is identified by its **txid**. Adding the same txid twice changes nothing (`ingest`).
- An output is identified by **txid:vout**.
- A pending transaction that later confirms is updated in place, never added again. A confirmed one is never marked pending again.

## One transaction

| Field | Meaning |
| --- | --- |
| `totalOutSats` | Every output added up once. Includes change. **Not** a payment from one person to another. |
| `totalInSats` | Every input added up. `null` if any input value is missing. |
| `feeSats` | Inputs minus outputs. `null` when an input value is missing, and for the miner's reward (coinbase). |
| `returnedToSenderSats` | Outputs that pay an address which also paid in. This is certain change. |
| `sentToOthersSats` | `totalOutSats` minus `returnedToSenderSats`. An **upper limit** of what left the sender: change sent to a new address can't be told apart. |
| `largestOutputSats` | The single largest output. |
| `confirmations` | Current height minus the block height, plus one. 0 while pending. |
| `feeRate` | Fee divided by virtual size (weight / 4), in sat/vB. |

## One address

| Field | Meaning |
| --- | --- |
| `balanceSats` | Confirmed received minus confirmed spent, plus pending received minus pending spent. |
| `confirmedBalanceSats` | The same, confirmed only. |
| `totalReceivedSats` / `totalSentSats` | All confirmed outputs paid to it / all of its confirmed outputs spent. |
| `netSats` per transaction | What the transaction paid to this address minus what this address paid in. `null` if one of its input values is missing. |

## Whale tracker

- Reads the newest 1 to 3 blocks. The block list gives each transaction's total output once. The miner's reward is left out.
- Transactions are kept if the total output is at or above the minimum (1 BTC or more). The largest 12 are read in full to get the largest output, change back to the sender, and what was sent to others.
- The page says when a block could not be read in full.
- The home page feed shows "Up to X BTC" whenever only the total output is known, because the real amount moved can be smaller.

## Price

- Average of two independent sources (mempool.space and Coinbase), with both values and the gap between them shown. If both fail, the page says the price is unavailable. Nothing is estimated.

## Network

- Height, recommended fees in sat/vB, the difficulty estimate (changes with every block) and the number of waiting transactions, all from mempool.space.
