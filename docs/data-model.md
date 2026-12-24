# Redis data model (as built)

Upstash REST, called with `fetch`. Only used when `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or the `UPSTASH_REDIS_REST_` names) are set.

| Key | Holds | Written by |
| --- | --- | --- |
| `kz:u:{name}` | Account: password and recovery hashes, or the wallet, plus a version `v` | `api/account.js` |
| `kz:d:{name}` | `{ rev, data }`. `data` has `prefs`, `watch` (20), `agents` = alert rules (30), `alerts` = alert events (50), `ai` (20), `book` (50), `notes` (50, 280 characters each), `chat` (30 messages, 2,000 characters each) | `api/account.js` `save`, with a revision check in one Lua script |
| `kz:s:{sha256(token)}` | Session: name and account version. 30 days | `api/account.js` |
| `kz:n:{sha256(id)}` | Wallet login message. 5 minutes, used once | `api/account.js` |
| `kz:r:{hash}` | Rate-limit counters | `api/account.js` |
| `krutez:{m,a,v,hour,guests,all}:…` | AI usage counters, one day | `api/agent.js` |

Rules:

- The account name always comes from the session cookie on the server. A name sent by the browser is only compared with it, never used instead.
- Every field is cleaned and size-limited on the server (`clean` in `api/account.js`) and in the browser (`tidy`).
- No private keys, seed phrases or provider keys are ever stored. The pages refuse to save or send text that looks like a seed phrase.
- Public Bitcoin lookups are cached in memory on each server copy (30 to 90 seconds) and at Vercel's edge (`s-maxage`), not in Redis.
