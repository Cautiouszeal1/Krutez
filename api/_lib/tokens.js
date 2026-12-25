// Token facts read straight from the Ethereum and Solana blockchains through free public nodes, plus a public price.
// No API key is needed. Nothing is estimated: a fact that can't be read is null and the page says so.
const { wallet: checksum } = require('./verify.js');
const { Problem } = require('./btc.js');

const ETH_NODES = ['https://ethereum-rpc.publicnode.com', 'https://eth.llamarpc.com'];
const SOL_NODES = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];
const TOKEN_PROGRAMS = { TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: 'SPL Token', TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: 'Token-2022' };

let fetcher = (url, opts) => fetch(url, opts); // replaced by the tests
const setFetch = f => { fetcher = f; cache.clear(); };
const cache = new Map();
const remember = async (key, ms, make) => {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return { value: hit.value, cached: true };
  const value = await make();
  cache.set(key, { value, until: Date.now() + ms });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return { value, cached: false };
};

// JSON-RPC call, trying the next public node when one fails.
const rpc = async (nodes, method, params) => {
  let last;
  for (const url of nodes) {
    try {
      const r = await fetcher(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) { last = new Error('HTTP ' + r.status); continue; }
      const j = await r.json();
      if (j.error) { last = new Error(j.error.message || 'RPC error'); if (/invalid|not found/i.test(last.message)) break; continue; }
      return { result: j.result, node: new URL(url).hostname };
    } catch (e) { last = e; }
  }
  throw new Problem(503, 'NODE_UNAVAILABLE', 'The public blockchain nodes did not answer. Try again in a minute.' + (last ? '' : ''));
};

// ---------- reading Ethereum contract answers ----------
const hexToBig = h => { const s = String(h || '').replace(/^0x/, ''); return s ? BigInt('0x' + s) : null; };
const utf8 = hex => { try { return Buffer.from(hex, 'hex').toString('utf8').replace(/\u0000+$/g, '').replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g, '').trim(); } catch { return ''; } };
// Control characters and invisible marks are removed, so a token can't hide or reverse letters in its name.
// name() and symbol() answer either an ABI string or, in some old tokens, a fixed 32-byte value.
const abiString = h => {
  const s = String(h || '').replace(/^0x/, '');
  if (!s || /^0*$/.test(s)) return null;
  if (s.length === 64) return utf8(s).slice(0, 64) || null;
  if (s.length >= 128) {
    const off = Number(BigInt('0x' + s.slice(0, 64))) * 2, len = Number(BigInt('0x' + s.slice(off, off + 64)));
    if (!Number.isSafeInteger(len) || len > 256) return null;
    return utf8(s.slice(off + 64, off + 64 + len * 2)).slice(0, 64) || null;
  }
  return null;
};
// Whole-number amount with decimals, as exact text.
const units = (raw, dec) => {
  if (raw === null || raw === undefined || dec === null || dec === undefined) return null;
  const v = BigInt(raw), d = BigInt(dec), base = 10n ** d, w = v / base, f = (v % base).toString().padStart(Number(d), '0').replace(/0+$/, '');
  return w.toString() + (f ? '.' + f : '');
};

const price = async (platform, address) => {
  try {
    const url = `https://api.coingecko.com/api/v3/simple/token_price/${platform}?contract_addresses=${encodeURIComponent(address)}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true&include_last_updated_at=true`;
    const r = await fetcher(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) return { status: r.status === 429 ? 'busy' : 'unavailable' };
    const j = await r.json(), row = j[address] || j[address.toLowerCase()] || Object.values(j)[0];
    if (!row || typeof row.usd !== 'number') return { status: 'not listed' };
    return { status: 'listed', usd: row.usd, marketCapUsd: row.usd_market_cap || null, volume24hUsd: row.usd_24h_vol || null, change24hPercent: typeof row.usd_24h_change === 'number' ? row.usd_24h_change : null, updatedAt: row.last_updated_at ? new Date(row.last_updated_at * 1000).toISOString() : null, source: 'CoinGecko' };
  } catch { return { status: 'unavailable' }; }
};

const ethereum = async input => {
  const a = checksum('evm', String(input || '').trim());
  if (!a) throw new Problem(400, 'INVALID_ADDRESS', 'That is not a valid Ethereum address. It starts with 0x and has 40 more characters.');
  return remember('eth:' + a, 120000, async () => {
    const call = data => rpc(ETH_NODES, 'eth_call', [{ to: a, data }, 'latest']).then(x => x.result).catch(() => null);
    const code = await rpc(ETH_NODES, 'eth_getCode', [a, 'latest']);
    if (!code.result || code.result === '0x') throw new Problem(404, 'NOT_A_CONTRACT', 'That address is a normal wallet, not a token contract.');
    const [name, symbol, decimals, supply] = await Promise.all([call('0x06fdde03'), call('0x95d89b41'), call('0x313ce567'), call('0x18160ddd')]);
    const dec = decimals && decimals !== '0x' ? Number(hexToBig(decimals)) : null;
    const raw = supply && supply !== '0x' ? hexToBig(supply) : null;
    if (raw === null && dec === null) throw new Problem(404, 'NOT_A_TOKEN', 'That contract does not answer like an ERC-20 token.');
    const okDec = dec !== null && dec <= 36 ? dec : null;
    return {
      network: 'ethereum', address: a, standard: 'ERC-20', name: abiString(name), symbol: abiString(symbol), decimals: okDec,
      totalSupplyRaw: raw === null ? null : raw.toString(), totalSupply: units(raw, okDec),
      authorities: null, price: await price('ethereum', a),
      explorer: 'https://etherscan.io/token/' + a, node: code.node, readAt: new Date().toISOString()
    };
  });
};

const solana = async input => {
  const a = checksum('sol', String(input || '').trim());
  if (!a) throw new Problem(400, 'INVALID_ADDRESS', 'That is not a valid Solana address.');
  return remember('sol:' + a, 120000, async () => {
    const r = await rpc(SOL_NODES, 'getAccountInfo', [a, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    const v = r.result && r.result.value;
    if (!v) throw new Problem(404, 'NOT_FOUND', 'No account exists at that address on Solana.');
    const parsed = v.data && v.data.parsed;
    if (!TOKEN_PROGRAMS[v.owner] || !parsed || parsed.type !== 'mint') throw new Problem(404, 'NOT_A_TOKEN', 'That address is not a token mint. Paste the token mint address, not a wallet.');
    const info = parsed.info || {};
    const dec = Number.isInteger(info.decimals) ? info.decimals : null;
    return {
      network: 'solana', address: a, standard: TOKEN_PROGRAMS[v.owner], name: null, symbol: null, decimals: dec,
      totalSupplyRaw: info.supply != null ? String(info.supply) : null, totalSupply: info.supply != null ? units(info.supply, dec) : null,
      authorities: { mint: info.mintAuthority || null, freeze: info.freezeAuthority || null, canMintMore: Boolean(info.mintAuthority), canFreeze: Boolean(info.freezeAuthority) },
      price: await price('solana', a),
      explorer: 'https://solscan.io/token/' + a, node: r.node, readAt: new Date().toISOString()
    };
  });
};

const token = async (network, address) => {
  if (network === 'ethereum') { const r = await ethereum(address); return { data: r.value, source: r.value.node + (r.value.price.source ? ' + CoinGecko' : ''), cached: r.cached }; }
  if (network === 'solana') { const r = await solana(address); return { data: r.value, source: r.value.node + (r.value.price.source ? ' + CoinGecko' : ''), cached: r.cached }; }
  throw new Problem(400, 'UNSUPPORTED_NETWORK', 'Choose Ethereum or Solana.');
};

module.exports = { token, abiString, units, setFetch };
