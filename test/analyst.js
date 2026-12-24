// The AI analyst gets real evidence from the server, not from the browser. No network: the provider and the AI are fakes.
process.env.SITE_HOSTS = 'krutez.com';
process.env.GROQ_API_KEY = 'test-key-not-real';
delete process.env.KV_REST_API_URL; delete process.env.UPSTASH_REDIS_REST_URL;
const B = require('../api/_lib/btc.js');
let ok = 0, bad = 0;
const t = (name, cond, extra) => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const h = n => n.toString(16).padStart(64, '0');
const X = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', Y = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const pay = { txid: h(1), vin: [{ txid: h(9), vout: 0, prevout: { scriptpubkey_address: X, value: 500000000 } }], vout: [{ scriptpubkey_address: Y, value: 400000000 }, { scriptpubkey_address: X, value: 99990000 }], weight: 800, status: { confirmed: true, block_height: 10 } };
const fx = { '/blocks/tip/height': 12, ['/tx/' + h(1)]: pay, '/v1/fees/recommended': { fastestFee: 2 }, '/v1/difficulty-adjustment': {}, '/mempool': { count: 1 } };
B.setFetch(async url => { const p = url.replace(/^https:\/\/[^/]+\/api/, ''); return p in fx ? { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => JSON.parse(JSON.stringify(fx[p])) } : { ok: false, status: 404, headers: { get: () => '' }, json: async () => ({}) }; });
let sent = null;
global.fetch = async (url, opts) => { sent = { url, body: JSON.parse(opts.body) }; return { ok: true, status: 200, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: 'Facts\n4 BTC went to another address [tx 00000000].' } }] }) }; };
const agent = require('../api/agent.js');
const call = b => new Promise(done => {
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(j) { done({ s: this.code, j }); } };
  agent({ method: 'POST', body: b, headers: { host: 'krutez.com', origin: 'https://krutez.com', 'x-real-ip': '2.2.2.2', 'content-length': JSON.stringify(b).length } }, res);
});
(async () => {
  let r = await call({ mode: 'evidence', question: 'What happened in ' + h(1) + '?' });
  t('evidence answer ok', r.s === 200 && r.j.parts && r.j.parts[0].text.includes('Facts'), r.j);
  t('sources returned to the page', Array.isArray(r.j.evidence) && r.j.evidence.some(s => s.type === 'tx' && s.id === h(1)), r.j.evidence);
  const prompt = sent && sent.body.messages.map(m => m.content).join('\n');
  t('model got the fetched transaction', prompt.includes('"sentToOthers":"4"') && prompt.includes('"returnedToSender":"0.9999"'), prompt && prompt.slice(0, 400));
  t('model told to separate fact from guess', prompt.includes('Possible explanations') && prompt.includes('Not known'));
  t('key never in the reply', !JSON.stringify(r.j).includes('test-key-not-real'));
  r = await call({ mode: 'evidence', question: '' });
  t('empty question refused', r.s === 400);
  r = await call({ mode: 'evidence', question: 'x'.repeat(700) });
  t('long question refused', r.s === 400);
  r = await call({ mode: 'evidence', question: 'Tell me about bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx' });
  t('bad checksum address is not looked up', r.s === 200 && !r.j.evidence.some(s => s.type === 'address'));
  console.log(`analyst: ${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
