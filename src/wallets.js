// Connects to wallets that are already in the visitor's browser or phone app.
// Only two things are ever requested: the public address, and a signed login message. Nothing here can move coins.
import { unhex, hex, readAddress, toChecksum } from './addr.js';
const W = window, enc = s => new TextEncoder().encode(s), b64 = b => btoa(String.fromCharCode(...b));
const ok = (chain, a) => { const r = readAddress(a); if (!r.ok || r.chain !== { btc: 'Bitcoin', evm: 'Ethereum', sol: 'Solana' }[chain]) throw Error('This wallet gave an address Krutez can\'t use. Switch it to ' + { btc: 'Bitcoin mainnet', evm: 'Ethereum', sol: 'Solana' }[chain] + ' and try again.'); return r.address; };
const evms = new Map(), sols = new Map();
W.addEventListener('eip6963:announceProvider', e => { const d = e.detail; if (d?.info?.uuid && d.provider) evms.set(d.info.rdns || d.info.uuid, d); });
const std = w => { try { if (w?.features?.['standard:connect'] && w.features['solana:signMessage']) sols.set(w.name, w); } catch {} };
const api = { register: (...l) => { l.forEach(std); return () => {}; } };
const ask = () => { try { W.dispatchEvent(new Event('eip6963:requestProvider')); } catch {} try { W.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api })); } catch {} };
W.addEventListener('wallet-standard:register-wallet', e => { try { e.detail(api); } catch {} });
ask();

const evm = (name, p, icon) => ({ id: 'evm:' + name, name, icon, chain: 'evm',
  connect: async () => ok('evm', (await p.request({ method: 'eth_requestAccounts' }))?.[0]),
  sign: async (m, a) => p.request({ method: 'personal_sign', params: ['0x' + hex(enc(m)), a] }) });
const solStd = w => ({ id: 'sol:' + w.name, name: w.name, icon: w.icon, chain: 'sol', acc: null,
  async connect() { const r = await w.features['standard:connect'].connect(); this.acc = (r?.accounts || w.accounts).find(a => a.chains.some(c => c.startsWith('solana:'))) || null; return ok('sol', this.acc?.address); },
  async sign(m) { const [r] = await w.features['solana:signMessage'].signMessage({ account: this.acc, message: enc(m) }); return b64(r.signature); } });
const solOld = (name, p) => ({ id: 'sol:' + name, name, chain: 'sol',
  connect: async () => { const r = await p.connect(); return ok('sol', String((r?.publicKey || p.publicKey))); },
  sign: async m => { const r = await p.signMessage(enc(m), 'utf8'); return b64(r.signature || r); } });
const unisat = (name, p) => ({ id: 'btc:' + name, name, chain: 'btc',
  connect: async () => ok('btc', (await p.requestAccounts())?.[0]),
  sign: async m => p.signMessage(m, 'ecdsa') });
const okxBtc = p => ({ id: 'btc:OKX Wallet', name: 'OKX Wallet', chain: 'btc', connect: async () => { const r = await p.connect(); return ok('btc', r?.address); }, sign: async m => p.signMessage(m, 'ecdsa') });
const rpc = async (p, method, params) => { const r = await p.request(method, params); if (r?.error) throw Object.assign(Error(r.error.message || 'The wallet refused.'), { code: r.error.code }); return r?.result ?? r; };
const xverse = p => ({ id: 'btc:Xverse', name: 'Xverse', chain: 'btc',
  connect: async () => { const note = 'Krutez only asks to see your address.'; let l; try { l = (await rpc(p, 'wallet_connect', { addresses: ['payment', 'ordinals'], message: note })).addresses; } catch (e) { if (e.code !== -32601) throw e; l = await rpc(p, 'getAccounts', { purposes: ['payment', 'ordinals'], message: note }); } return ok('btc', (l.find(a => a.purpose === 'payment') || l[0])?.address); },
  sign: async (message, address) => (await rpc(p, 'signMessage', { address, message, protocol: 'ECDSA' })).signature });
const leather = p => ({ id: 'btc:Leather', name: 'Leather', chain: 'btc',
  connect: async () => ok('btc', (await rpc(p, 'getAddresses')).addresses.find(a => a.symbol === 'BTC' && a.type === 'p2wpkh')?.address),
  sign: async message => (await rpc(p, 'signMessage', { message, paymentType: 'p2wpkh' })).signature });
const phantom = p => ({ id: 'btc:Phantom', name: 'Phantom', chain: 'btc',
  connect: async () => { const l = await p.requestAccounts(); return ok('btc', (l.find(a => a.purpose === 'payment') || l[0])?.address); },
  sign: async (m, a) => { const r = await p.signMessage(a, enc(m)); return b64(r.signature); } });

/* everything found right now, Bitcoin first */
export const find = () => {
  ask(); const l = [], put = f => { try { const w = f(); if (w && !l.some(x => x.id === w.id)) l.push(w); } catch {} };
  put(() => W.XverseProviders?.BitcoinProvider && xverse(W.XverseProviders.BitcoinProvider));
  put(() => W.unisat && unisat('UniSat', W.unisat));
  put(() => W.okxwallet?.bitcoin && okxBtc(W.okxwallet.bitcoin));
  put(() => W.LeatherProvider && leather(W.LeatherProvider));
  put(() => W.phantom?.bitcoin?.isPhantom && phantom(W.phantom.bitcoin));
  put(() => W.bitkeep?.unisat && unisat('Bitget Wallet', W.bitkeep.unisat));
  for (const d of evms.values()) put(() => evm(d.info.name, d.provider, d.info.icon));
  if (!evms.size && W.ethereum?.request) put(() => { const e = W.ethereum; return evm(e.isTrust || e.isTrustWallet ? 'Trust Wallet' : e.isCoinbaseWallet ? 'Coinbase Wallet' : e.isOkxWallet ? 'OKX Wallet' : e.isMetaMask ? 'MetaMask' : 'Browser wallet', e); });
  for (const w of sols.values()) put(() => solStd(w));
  if (!sols.size) { put(() => W.phantom?.solana && solOld('Phantom', W.phantom.solana)); put(() => W.solflare?.isSolflare && solOld('Solflare', W.solflare)); put(() => W.trustwallet?.solana && solOld('Trust Wallet', W.trustwallet.solana)); }
  return l;
};
/* An account that is kept in this browser is locked with a signature that only its wallet can make. Never change this text, or people could not open the accounts they have. */
export const lockText = (chain, address, host) => `${host} wants you to sign in with your ${{ btc: 'Bitcoin', evm: 'Ethereum', sol: 'Solana' }[chain]} account:\n${chain === 'evm' ? toChecksum(address) : address}\n\nOpen my Krutez account in this browser. This signature is the key to it, so never sign this text on another website. It can not move coins and costs nothing.\n\nURI: https://${host}/\nVersion: 1\n${{ btc: '', evm: 'Chain ID: 1\n', sol: 'Chain ID: mainnet\n' }[chain]}Nonce: krutezbrowserlock1\nIssued At: 2026-12-18T00:00:00.000Z`;
/* The numbers inside a signature. They stay the same when a wallet app writes the signature in another form. */
export const lockKey = (chain, sig) => {
  const s = String(sig).replace(/^smp/, ''), b = /^(0x)?([0-9a-f]{2}){64,}$/i.test(s) ? unhex(s) : Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  if (b.length < 64) throw Error('The wallet returned an unknown signature.');
  return hex(b.length === 65 ? chain === 'btc' ? b.slice(1) : b.slice(0, 64) : b);
};
/* on a phone, a wallet can open Krutez inside its own browser */
export const open = url => { const u = encodeURIComponent(url), bare = url.replace(/^https:\/\//, ''); return [
  ['Xverse', 'Bitcoin', 'https://connect.xverse.app/browser?url=' + u],
  ['Phantom', 'Bitcoin, Solana, Ethereum', `https://phantom.app/ul/browse/${u}?ref=${u}`],
  ['MetaMask', 'Ethereum', 'https://link.metamask.io/dapp/' + bare],
  ['Trust Wallet', 'Ethereum', 'https://link.trustwallet.com/open_url?coin_id=60&url=' + u],
  ['OKX Wallet', 'Bitcoin, Ethereum', 'https://web3.okx.com/download?deeplink=' + encodeURIComponent('okx://wallet/dapp/url?dappUrl=' + u)],
  ['Coinbase Wallet', 'Ethereum', 'https://go.cb-w.com/dapp?cb_url=' + u]]; };
const REFUSED = /reject|denied|cancel|declin|refus|closed/i;
export const plain = e => { const c = e?.code; return c === 4001 || c === -32000 && REFUSED.test(e.message) || REFUSED.test(e?.message || '') ? 'You cancelled it in the wallet. Nothing was changed.' : c === -32002 || /already (pending|processing)/i.test(e?.message || '') ? 'Your wallet already has a request open. Open the wallet and finish or cancel it, then try again.' : e?.late ? 'The wallet did not answer. Open it, make sure it is unlocked, then try again.' : /Krutez can't use/.test(e?.message || '') ? e.message : 'The wallet could not finish. Unlock it, then try again.'; };
/* a wallet that never answers must not freeze the page */
export const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(Error('late'), { late: true })), ms); })]).finally(() => clearTimeout(t)); };
