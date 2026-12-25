// Token lookups on Ethereum and Solana. No network: nodes and the price service are fakes.
process.env.SITE_HOSTS = 'krutez.com';
const T = require('../api/_lib/tokens.js');
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };

const USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7', MKR = '0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2', VITALIK = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const USDC_SOL = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', WALLET_SOL = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';
const word = n => BigInt(n).toString(16).padStart(64, '0');
const str = s => { const h = Buffer.from(s).toString('hex'); return '0x' + word(32) + word(s.length) + h.padEnd(Math.ceil(h.length / 64) * 64, '0'); };
const ustr = s => { const h = Buffer.from(s).toString('hex'); return '0x' + word(32) + word(Buffer.byteLength(s)) + h.padEnd(Math.ceil(h.length / 64) * 64, '0'); };
const b32 = s => '0x' + Buffer.from(s).toString('hex').padEnd(64, '0');

t('abi string', T.abiString(str('Tether USD')) === 'Tether USD');
t('bytes32 string', T.abiString(b32('MKR')) === 'MKR');
t('empty string', T.abiString('0x') === null);
t('hidden and reversing marks are removed from names', T.abiString(ustr('US\u202eDT\u200b')) === 'USDT' && T.abiString(ustr('Te\u2066ther\u00ad')) === 'Tether');
t('units exact', T.units('1000000123', 6) === '1000.000123' && T.units('5', 0) === '5' && T.units('100', 2) === '1');

const eth = { [USDT.toLowerCase()]: { code: '0x6080', name: str('Tether USD'), symbol: str('USDT'), dec: '0x' + word(6), sup: '0x' + word('96017829837514012') },
  [MKR.toLowerCase()]: { code: '0x6080', name: b32('Maker'), symbol: b32('MKR'), dec: '0x' + word(18), sup: '0x' + word('977631036950000000000000') },
  [VITALIK.toLowerCase()]: { code: '0x' } };
const sel = { '0x06fdde03': 'name', '0x95d89b41': 'symbol', '0x313ce567': 'dec', '0x18160ddd': 'sup' };
let firstDown = true, priceMode = 'listed', ethCalls = 0;
T.setFetch(async (url, opts) => {
  const res = (status, j) => ({ ok: status === 200, status, json: async () => j });
  if (url.includes('coingecko')) {
    if (priceMode === 'busy') return res(429, {});
    if (priceMode === 'none') return res(200, {});
    const a = decodeURIComponent(url.match(/contract_addresses=([^&]+)/)[1]);
    return res(200, { [a.toLowerCase()]: { usd: 1.0002, usd_market_cap: 96e9, usd_24h_vol: 5e10, usd_24h_change: 0.01, last_updated_at: 1798000000 } });
  }
  const b = JSON.parse(opts.body);
  if (url.includes('ethereum-rpc')) { if (firstDown) return res(500, {}); }
  if (url.includes('llamarpc') || url.includes('ethereum-rpc')) {
    ethCalls++;
    const p = b.params[0], to = (typeof p === 'string' ? p : p.to).toLowerCase(), e = eth[to];
    if (b.method === 'eth_getCode') return res(200, { result: e ? e.code : '0x' });
    return res(200, { result: e && e[sel[p.data]] || '0x' });
  }
  if (url.includes('solana')) {
    const a = b.params[0];
    if (a === USDC_SOL) return res(200, { result: { value: { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: { parsed: { type: 'mint', info: { decimals: 6, supply: '9999999999123456', mintAuthority: 'BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG', freezeAuthority: null } } } } } });
    if (a === WALLET_SOL) return res(200, { result: { value: { owner: '11111111111111111111111111111111', data: ['', 'base64'] } } });
    return res(200, { result: { value: null } });
  }
  return res(404, {});
});

(async () => {
  let r = await T.token('ethereum', USDT);
  t('erc20 read with node failover', r.data.name === 'Tether USD' && r.data.symbol === 'USDT' && r.data.decimals === 6 && r.data.totalSupply === '96017829837.514012', r.data);
  t('erc20 source names the node', r.source.includes('llamarpc') && r.source.includes('CoinGecko'));
  t('price listed', r.data.price.status === 'listed' && r.data.price.usd === 1.0002 && r.data.price.updatedAt);
  t('explorer link', r.data.explorer.endsWith(USDT.toLowerCase()));
  firstDown = false;
  r = await T.token('ethereum', MKR);
  t('bytes32 token', r.data.name === 'Maker' && r.data.symbol === 'MKR' && r.data.totalSupply === '977631.03695');
  const calls = ethCalls; await T.token('ethereum', MKR);
  t('cached', ethCalls === calls);
  const fails = async (f, code) => { try { await f(); return false; } catch (e) { return e.code === code; } };
  t('wallet is not a contract', await fails(() => T.token('ethereum', VITALIK), 'NOT_A_CONTRACT'));
  t('bad checksum refused', await fails(() => T.token('ethereum', USDT.replace('C1', 'c1')), 'INVALID_ADDRESS'));
  priceMode = 'none';
  r = await T.token('solana', USDC_SOL);
  t('spl mint read', r.data.standard === 'SPL Token' && r.data.decimals === 6 && r.data.totalSupply === '9999999999.123456', r.data);
  t('authorities shown', r.data.authorities.canMintMore === true && r.data.authorities.canFreeze === false);
  t('unlisted price says so', r.data.price.status === 'not listed' && r.source.indexOf('CoinGecko') === -1);
  t('solana wallet is not a mint', await fails(() => T.token('solana', WALLET_SOL), 'NOT_A_TOKEN'));
  t('bad solana address', await fails(() => T.token('solana', 'abc'), 'INVALID_ADDRESS'));
  T.setFetch(async () => { throw new Error('offline'); });
  t('nodes down gives clear error', await fails(() => T.token('ethereum', USDT), 'NODE_UNAVAILABLE'));
  console.log(`tokens: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
