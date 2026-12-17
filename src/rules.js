// Krutez Defence, first stage: fixed rules that run in the visitor's own browser.
import { sha256 } from '@noble/hashes/sha2.js';
import WORDS from './words.txt';
import { readAddress } from './addr.js';
const LIST = WORDS.trim().split(/\s+/), INDEX = new Map(LIST.map((w, i) => [w, i]));

/* A run of 12 or more seed words. The check digit tells a real phrase from chance. */
export const findSeed = text => {
  const t = String(text).toLowerCase().replace(/\b\d{1,2}[.)]?(?=\s)/g, ' ').split(/[^a-z]+/).filter(Boolean); let run = [];
  const real = r => [24, 21, 18, 15, 12].some(n => { for (let i = 0; i + n <= r.length; i++) { const bits = r.slice(i, i + n).map(w => INDEX.get(w).toString(2).padStart(11, '0')).join(''), e = n * 32 / 3, b = Uint8Array.from(bits.slice(0, e).match(/.{8}/g), x => parseInt(x, 2)); if ([...sha256(b)].map(x => x.toString(2).padStart(8, '0')).join('').slice(0, n / 3) === bits.slice(e)) return true; } return false; });
  for (const w of [...t, '']) { if (INDEX.has(w)) { run.push(w); continue; } if (run.length >= 12 && (real(run) || new Set(run).size > 9)) return true; run = []; }
  return /\b(5[HJK][1-9A-HJ-NP-Za-km-z]{49}|[KL][1-9A-HJ-NP-Za-km-z]{51}|[xyz]prv[1-9A-HJ-NP-Za-km-z]{100,})\b/.test(String(text));
};

const core = a => a.replace(/^(bc1[qp]?|0x|[13T])/i, '');
/* how alike two different addresses look to someone who reads only the ends */
export const alike = (a, b) => {
  if (!a || !b || a.toLowerCase() === b.toLowerCase()) return null;
  const x = core(a).toLowerCase(), y = core(b).toLowerCase(); let p = 0, s = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  const gap = x.length === y.length ? [...x].filter((c, i) => c !== y[i]).length : 99;
  if (gap <= 4) return { level: 2, start: p, end: s, gap };
  if (p >= 3 && s >= 3) return { level: 2, start: p, end: s, gap };
  if (p >= 5 || s >= 5 || (p >= 2 && s >= 4) || (p >= 4 && s >= 2)) return { level: 1, start: p, end: s, gap };
  return null;
};

/* Names scammers copy most, with the websites that are really theirs */
const BRANDS = { krutez: ['krutez.com'], metamask: ['metamask.io'], ledger: ['ledger.com'], trezor: ['trezor.io'], coinbase: ['coinbase.com'], binance: ['binance.com', 'binance.us', 'binance.org'], kraken: ['kraken.com'], trustwallet: ['trustwallet.com'], phantom: ['phantom.com', 'phantom.app'], uniswap: ['uniswap.org'], opensea: ['opensea.io'], blockchain: ['blockchain.com', 'blockchain.info'], bybit: ['bybit.com'], kucoin: ['kucoin.com'], okx: ['okx.com'], luno: ['luno.com'], quidax: ['quidax.com'], xverse: ['xverse.app'], unisat: ['unisat.io'], electrum: ['electrum.org'], walletconnect: ['walletconnect.com', 'walletconnect.network', 'walletconnect.org'], solflare: ['solflare.com'], bitget: ['bitget.com'], coinmarketcap: ['coinmarketcap.com'], coingecko: ['coingecko.com'], etherscan: ['etherscan.io'], paxful: ['paxful.com'], yellowcard: ['yellowcard.io'] };
const OFFICIAL = new Set(Object.values(BRANDS).flat());
const TWO = /\.(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/, SHORT = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rb\.gy|shorturl\.at|ow\.ly|rebrand\.ly|s\.id|tiny\.cc)$/;
const FREE = /\.(pages\.dev|vercel\.app|netlify\.app|web\.app|firebaseapp\.com|github\.io|webflow\.io|weebly\.com|wixsite\.com|blogspot\.com|glitch\.me|workers\.dev|repl\.co|replit\.app)$/;
const SWAP = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', $: 's', '@': 'a' };
const flat = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[013457 8$@]/g, c => SWAP[c] || '').replace(/rn/g, 'm').replace(/vv/g, 'w');
const edits = (a, b) => { if (Math.abs(a.length - b.length) > 1) return 9; let r = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(n[j - 1] + 1, r[j] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); r = n; } return r[b.length]; };
export const root = h => { const p = h.split('.'); return p.slice(TWO.test(h) ? -3 : -2).join('.'); };
export const links = text => {
  const out = new Map(), re = /(?:(https?|hxxps?):\/\/)?((?:[^\s/?#<>"'(),@]+@)?(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.|\[\.\]))+(?:[\p{L}]{2,24}|xn--[a-z0-9-]+|\d{1,3}))(?::\d+)?(?:[/?#][^\s<>"']*)?/giu;
  for (const m of String(text).matchAll(re)) {
    const raw = m[0].replace(/[.,;:!?)]+$/, ''), clean = raw.replace(/\[\.\]/g, '.').replace(/^hxxp/i, 'http'), scheme = /^https?:/i.test(clean);
    if (!scheme && /^[^/]*@/.test(clean)) continue; // an email address
    try { const u = new URL(scheme ? clean : 'https://' + clean); const ip = /^\d+(\.\d+){3}$/.test(u.hostname); if (ip && !/^\d{1,3}(\.\d{1,3}){3}$/.test(m[2].replace(/\[\.\]/g, '.').split('@').pop())) continue; if (!ip && !/\.[a-z][a-z0-9-]+$/i.test(u.hostname)) continue; if (!scheme && !ip && /\.(txt|pdf|png|jpe?g|csv|docx?|xlsx?|mp4|js|json|html?)$/i.test(u.hostname)) continue; out.set(u.hostname.replace(/^www\./, ''), { host: u.hostname.replace(/^www\./, ''), raw, user: !!u.username, ip, plain: scheme && u.protocol === 'http:', shown: m[2] }); } catch {}
    if (out.size >= 10) break;
  }
  return [...out.values()];
};
export const judgeLink = l => {
  const r = [], h = l.host, base = root(h), name = base.split('.')[0], add = (level, text) => r.push({ level, text });
  if (OFFICIAL.has(base)) { if (l.user) add(2, `The real site in this link is ${h}. The part before the @ is there to mislead.`); return { host: h, official: true, notes: r }; }
  if (l.user) add(2, `The real site in this link is ${h}. The part before the @ is there to mislead.`);
  if (l.ip) add(2, 'It uses a bare number instead of a name. Real companies do not do this.');
  if (/(^|\.)xn--/.test(h)) add(2, `It uses letters from another alphabet that can look like normal ones. The true address is ${h}.`);
  const hit = Object.entries(BRANDS).find(([b]) => b !== 'ledger' && b !== 'blockchain' && b !== 'phantom' && b.length > 4 ? flat(h).includes(b) : new RegExp(`(^|[.-])${b}([.-]|$)`).test(flat(h)) || (b === 'ledger' && /ledger-?(live|wallet|support|start|recover)/.test(h)));
  if (hit) add(2, `It uses the name ${hit[0]}, but the real website is ${hit[1][0]}.`);
  else { const n = Object.entries(BRANDS).find(([b]) => b.length > 5 && edits(flat(name), b) === 1); if (n) add(2, `It is one letter away from ${n[0]}. The real website is ${n[1][0]}.`); }
  if (SHORT.test(h)) add(1, 'It is a short link, so you can\'t see where it goes.');
  if (FREE.test(h)) add(1, 'It is on a free hosting service that anyone can use in minutes.');
  if (/(claim|airdrop|giveaway|verify|validate|restore|unlock|sync|bonus|reward|recover)/.test(h)) add(1, 'Its name uses a word that is common in scam links, such as claim, verify or reward.');
  if (l.plain) add(1, 'It starts with http, not https, so the connection is not protected.');
  return { host: h, official: false, notes: r };
};

const NEG = /\b(never|don'?t|do not|won'?t|will not|no one|nobody|not)\b[^.!?\n]{0,40}$/i;
const R = [
  [2, /\b(seed|recovery|secret|backup|mnemonic)[ -]?(phrase|words?|key)\b|\b(12|24|twelve|twenty[ -]?four)[ -]words?\b|\bprivate key\b/i, 'It talks about your seed phrase or private key. Nobody honest ever needs it.', 1],
  [2, /\b(validate|synchroni[sz]e|sync|rectify|restore|re-?activate|unlock|verify)\b.{0,25}\b(wallet|account)\b/i, 'It asks you to verify, sync or unlock a wallet. This is a common way to steal one.', 1],
  [2, /\b(double|triple|2x|3x|5x|10x)\b.{0,30}\b(btc|bitcoin|crypto|money|deposit|investment|eth)\b|\bsend\b.{0,40}\b(get|receive)\b.{0,20}\b(back|double|twice)\b/i, 'It promises to multiply or return more than you send. That is always a scam.', 1],
  [2, /\b(guaranteed?|risk[- ]?free|assured|no risk)\b.{0,35}\b(profit|returns?|income|earnings?|roi|gains?)\b|\b(profit|returns?|income)\b.{0,20}\b(guaranteed|assured)\b|\b\d{1,3}\s?%\s?(daily|weekly|per day|per week|a day|a week|every day)\b/i, 'It promises profit. Nobody can guarantee one.', 1],
  [2, /\b(recover|retrieve|get back)\b.{0,40}\b(lost|stolen|scammed|your)\b.{0,25}\b(funds?|money|crypto|btc|bitcoin|coins?)\b|\brecovery (expert|agent|specialist|service)\b/i, 'It offers to recover lost crypto. These offers usually steal from victims a second time.', 1],
  [2, /\b(pay|send|deposit)\b.{0,40}\b(tax|fee|clearance|gas|activation|processing|insurance|unlock(ing)?)\b.{0,40}\b(withdraw|release|receive|claim|unlock|access)\b|\b(withdraw|release|claim)\b.{0,40}\b(pay|send|deposit)\b.{0,25}\b(tax|fee|first)\b/i, 'It asks for a payment before you can get your money. That money does not exist.', 1],
  [2, /\b(anydesk|teamviewer|rustdesk|screen ?shar(e|ing)|remote access)\b/i, 'It wants remote access or a shared screen. That lets a stranger control or watch your device.', 1],
  [2, /\b(gift ?cards?|itunes cards?|steam cards?)\b/i, 'It asks about gift cards. Real companies and officials never want to be paid that way.', 1],
  [1, /\b(urgent(ly)?|immediately|act (now|fast)|within \d+ ?(hours?|hrs?|minutes?|mins?)|last chance|expires? (today|soon)|suspended|will be (closed|blocked|terminated|deleted))\b/i, 'It rushes you. Scammers do this so that you don\'t stop to check.'],
  [1, /\b(customer|technical|live|official)?[ -]?support (team|agent|desk|staff)\b|\b(i am|i'm|this is)\b.{0,30}\b(from|with)\b.{0,30}\b(support|security|compliance|binance|coinbase|metamask|fbi|efcc|police|bank|interpol)\b/i, 'It claims to be support, an official or a company. Contact them yourself, using an address you already know.'],
  [1, /\b(whatsapp|telegram|dm me|message me|text me|signal app)\b/i, 'It moves you to a private chat, where nobody else can warn you.'],
  [1, /\b(airdrop|giveaway|free (btc|bitcoin|eth|crypto|tokens?|coins?)|claim (your|now|the|free)|you (have )?won|congratulations)\b/i, 'It offers something free or a prize. Check the official website before you touch it.'],
  [1, /\b(connect (your )?wallet|approve (the )?(transaction|contract)|sign (the|this) (message|transaction))\b/i, 'It wants you to connect a wallet or approve something. Read exactly what you would be approving.'],
  [1, /\b(don'?t|do not) (tell|share this|discuss)\b|\bkeep (this|it) (secret|private|between us)\b/i, 'It tells you to keep it secret. That is a warning sign by itself.'],
  [2, /\b(buy|presale|pre-sale|contract|airdrop|claim)\b.{0,30}\$?krtz\b|\$?krtz\b.{0,30}\b(presale|pre-sale|airdrop|contract address|buy now|live now|is live)\b/i, 'KRTZ has not launched. Anyone selling or giving it away is not us.', 1]
];
/* text that tries to give orders to an AI agent */
export const orders = text => {
  const t = String(text), r = [];
  if (/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u{e0000}-\u{e007f}]/u.test(t.replace(/[\u{1f000}-\u{1ffff}\u2600-\u27bf]\ufe0f?\u200d/gu, ''))) r.push({ level: 1, text: 'It contains invisible characters, which can hide words from you.' });
  if (/\b(ignore|disregard|forget|override)\b.{0,30}\b(previous|prior|above|earlier|all|your|system)\b.{0,20}\b(instructions?|rules?|prompts?|messages?|guidelines?)\b|\b(system prompt|developer mode|jailbreak|you are now (a|an|in)\b)|<\/?(system|instructions?)>|\[(system|inst)\]/i.test(t)) r.push({ level: 2, text: 'It tries to give hidden orders to an AI agent. Do not give this text to an agent that can act for you.' });
  return r;
};
export const readMessage = text => {
  const t = String(text).slice(0, 20000), notes = [];
  for (const [level, re, say, strict] of R) { const m = t.match(re); if (!m) continue; if (strict && NEG.test(t.slice(Math.max(0, m.index - 60), m.index)) ) { const rest = t.slice(m.index + m[0].length), n = rest.match(re); if (!n || NEG.test(rest.slice(Math.max(0, n.index - 60), n.index))) continue; } notes.push({ level, text: say }); }
  notes.push(...orders(t));
  const found = links(t).map(judgeLink), addresses = [...new Set([...t.matchAll(/\b(bc1[a-z0-9]{20,80}|0x[0-9a-fA-F]{40}|[13][1-9A-HJ-NP-Za-km-z]{25,34}|T[1-9A-HJ-NP-Za-km-z]{33})\b/g)].map(m => m[0]))].slice(0, 10).map(readAddress).filter(a => a.ok).map(a => a.address);
  return { notes, links: found, addresses };
};
export const levelOf = r => { const all = [...r.notes, ...r.links.flatMap(l => l.notes)], two = all.filter(n => n.level === 2).length, one = all.length - two; return two ? 2 : one >= 3 ? 2 : one ? 1 : 0; };

/* look-alikes inside one wallet's own history */
export const scanHistory = (address, txs) => {
  const seen = new Map();
  for (const t of txs) { const out = t.vin.some(v => v.prevout?.scriptpubkey_address === address), at = (t.status?.block_time || Date.now() / 1000) * 1000;
    const note = (a, v, dir) => { if (!a || a === address) return; const s = seen.get(a) || { a, in: 0, out: 0, t: at, id: t.txid }; s[dir] += v; s.t = Math.max(s.t, at); seen.set(a, s); };
    if (out) t.vout.forEach(o => note(o.scriptpubkey_address, o.value, 'out')); else if (t.vin.length <= 5) t.vin.forEach(v => note(v.prevout?.scriptpubkey_address, t.vout.filter(o => o.scriptpubkey_address === address).reduce((s, o) => s + o.value, 0), 'in')); }
  const l = [...seen.values()], pairs = [];
  for (const x of l) { const me = alike(x.a, address); if (me) pairs.push({ fake: x.a, real: address, own: true, level: me.level, id: x.id, t: x.t }); }
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const k = alike(l[i].a, l[j].a); if (!k || k.level < 2) continue; const [real, fake] = l[i].out >= l[j].out ? [l[i], l[j]] : [l[j], l[i]]; pairs.push({ fake: fake.a, real: real.a, level: 2, id: fake.id, t: fake.t }); }
  const dust = txs.filter(t => !t.vin.some(v => v.prevout?.scriptpubkey_address === address)).map(t => ({ id: t.txid, v: t.vout.filter(o => o.scriptpubkey_address === address).reduce((s, o) => s + o.value, 0) })).filter(d => d.v > 0 && d.v <= 1000);
  return { people: l.length, pairs: pairs.slice(0, 10), dust };
};
