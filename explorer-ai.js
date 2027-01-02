// Krutez AI tools: AI assistant, PDF assistant, research assistant and writing assistant.
// Every request goes through /api/agent, so the AI service key stays on the server. Daily limits apply.
// Conversations are saved only in this browser. PDFs are read in the browser with pdf.js (Apache-2.0);
// only the text needed to answer a question is sent, and nothing is stored on Krutez.
'use strict';
(() => {
  if (!window.KXT || !window.KD) return;
  const P = window.KXT.pages, { store, uid, help } = window.KD;

  let status = null;
  const aiStatus = async () => {
    if (status && Date.now() - status.t < 60000) return status;
    try { const r = await fetch('/api/agent', { headers: { accept: 'application/json' } }); const j = await r.json(); status = { ready: Boolean(j.ready), web: Boolean(j.web), max: Number(j.max) || 8000, t: Date.now() }; }
    catch { status = { ready: false, web: false, max: 8000, t: Date.now(), offline: true }; }
    return status;
  };
  const ask = async payload => {
    let r; try { r = await fetch('/api/agent', { method: 'POST', headers: { 'Content-Type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(60000) }); }
    catch (e) { throw new Error(e.name === 'TimeoutError' ? 'The AI took too long. Try a shorter request.' : 'No connection. Check your internet and try again.'); }
    let j; try { j = await r.json(); } catch { throw new Error('The answer could not be read. Try again.'); }
    if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.');
    const txt = (j.parts || []).map(p => p.text || '').join('').trim();
    if (!txt) throw new Error('The AI returned an empty answer. Try again.');
    return { text: txt, left: j.left, cut: j.cut, web: j.web };
  };
  // Plain text to paragraphs; short lines that look like headings are shown bold.
  const render = (h, text, heads = []) => h('div', { class: 'aiout' }, text.split(/\n{2,}|\n(?=\S)/).filter(x => x.trim()).map(par => {
    const t = par.trim(), isHead = t.length < 60 && (heads.some(x => t.replace(/[:#*]/g, '').trim().toLowerCase() === x.toLowerCase()) || /^#{1,3}\s/.test(t));
    return isHead ? h('h3', null, t.replace(/^#+\s*/, '').replace(/:$/, '')) : h('p', null, t.replace(/^\*\*|\*\*$/g, ''));
  }));
  const copyBtn = (h, get, label = 'Copy') => { const b = h('button', { type: 'button', class: 'alt small', onclick: async () => { try { await navigator.clipboard.writeText(get()); b.textContent = 'Copied'; } catch { b.textContent = 'Copy failed'; } setTimeout(() => { b.textContent = label; }, 1500); } }, label); return b; };
  const offCard = (h, s) => h('section', { class: 'card status wait' }, h('h2', null, 'The AI is not switched on yet'),
    h('p', null, s.offline ? 'Krutez could not reach its AI service. Check your connection and try again.' : 'This tool is built and ready, but the Krutez AI service has not been connected on the server yet, so it cannot answer right now. Everything else on Krutez works.'),
    h('p', { class: 'sub' }, 'Site owner: the setup steps are in README.md.'));
  const leftNote = (h, left) => Number.isFinite(left) && left >= 0 ? h('p', { class: 'sub' }, left + (left === 1 ? ' free AI task' : ' free AI tasks') + ' left today.') : null;
  const SAFE = 'Krutez AI can be wrong. It has no live prices or balances, never gives financial advice, and never needs your seed phrase or keys.';

  // ---------- 10. Krutez AI assistant ----------
  P.assistant = async (K, _, token) => {
    const { h, show } = K;
    const s = await aiStatus(); if (token !== K.route.token) return;
    let chats = store.get('chats', []), cur = chats[0] && chats[0].id;
    const saveAll = () => { chats = chats.slice(0, 30); store.set('chats', chats); };
    const get = () => chats.find(c => c.id === cur);
    const log = h('div', { class: 'chatlog', 'aria-live': 'polite' }), list = h('div', { class: 'chatlist' }), note = h('p', { class: 'sub' });
    const inp = h('textarea', { rows: 3, maxlength: 4000, placeholder: 'Ask about Bitcoin, wallets, fees, security…', 'aria-label': 'Your question', disabled: !s.ready });
    const send = h('button', { type: 'button', disabled: !s.ready }, 'Send');
    const drawList = () => list.replaceChildren(h('button', { type: 'button', onclick: () => { cur = null; draw(); inp.focus(); } }, '+ New conversation'),
      ...chats.map(c => h('button', { type: 'button', class: 'alt' + (c.id === cur ? ' on' : ''), 'aria-pressed': String(c.id === cur), onclick: () => { cur = c.id; draw(); } }, c.title)));
    const bubble = m => h('div', { class: 'msg ' + m.role }, m.role === 'assistant' ? render(h, m.content) : h('p', null, m.content), m.role === 'assistant' ? h('div', { class: 'msgbar' }, copyBtn(h, () => m.content)) : null);
    const draw = () => {
      const c = get();
      log.replaceChildren(...(c && c.messages.length ? c.messages.map(bubble) : [h('div', { class: 'empty' }, h('p', null, 'Ask anything about Bitcoin and crypto. Try:'), h('div', { class: 'chips' }, ['What is a seed phrase and how do I keep it safe?', 'Why are Bitcoin fees higher some days?', 'What is the difference between a hot and a cold wallet?', 'How does the halving work?'].map(q => h('button', { type: 'button', class: 'chip', disabled: !s.ready, onclick: () => { inp.value = q; go(); } }, q))))]));
      drawList(); log.scrollTop = log.scrollHeight;
    };
    const go = async () => {
      const q = inp.value.trim(); if (!q || send.disabled) return;
      let c = get();
      if (!c) { c = { id: uid(), title: q.slice(0, 48) + (q.length > 48 ? '…' : ''), messages: [], updated: Date.now() }; chats.unshift(c); cur = c.id; }
      c.messages.push({ role: 'user', content: q }); c.updated = Date.now(); inp.value = ''; saveAll(); draw();
      const wait = h('div', { class: 'msg assistant' }, h('p', { class: 'loading' }, 'Thinking…')); log.append(wait); log.scrollTop = log.scrollHeight;
      send.disabled = true;
      try {
        const r = await ask({ mode: 'chat', messages: c.messages.slice(-12) });
        c.messages.push({ role: 'assistant', content: r.text + (r.cut ? '\n\n(The answer was cut short.)' : '') }); saveAll(); note.replaceChildren(leftNote(h, r.left) || '');
      } catch (e) { wait.replaceChildren(h('p', { class: 'err' }, e.message)); send.disabled = false; return; }
      send.disabled = false; if (token === K.route.token) draw();
    };
    send.addEventListener('click', go);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
    const clear = h('button', { type: 'button', class: 'alt small', onclick: () => { const c = get(); if (!c || !confirm('Delete this conversation?')) return; chats = chats.filter(x => x.id !== cur); cur = chats[0] && chats[0].id; saveAll(); draw(); } }, 'Delete conversation');
    const wipe = h('button', { type: 'button', class: 'alt small', onclick: () => { if (!chats.length || !confirm('Delete all saved conversations in this browser?')) return; chats = []; cur = null; saveAll(); draw(); } }, 'Clear all');
    show(K.back(), h('h1', null, 'Krutez AI assistant'), h('p', { class: 'sub' }, 'Plain answers about Bitcoin, blockchains, wallets, fees, markets and security. ' + SAFE),
      ...(s.ready ? [] : [offCard(h, s)]),
      h('div', { class: 'chatwrap' }, h('aside', { class: 'card' }, h('h2', null, 'Conversations'), list, h('div', { class: 'pager' }, clear, wipe), h('p', { class: 'sub' }, 'Saved only in this browser.')),
        h('section', { class: 'card chatmain' }, log, h('div', { class: 'chatin' }, inp, send), note)),
      help(h, 'Type a question and press Send (or Enter). Shift+Enter adds a new line.', 'Each conversation is kept in this browser so you can come back to it. Start a new one for a new topic.', 'For live prices use Markets; for a transaction or address use the explorer search.'));
    draw();
  };

  // ---------- 11. AI PDF assistant ----------
  let pdfjs = null;
  const loadPdf = async () => {
    if (pdfjs) return pdfjs;
    pdfjs = await import('/vendor/pdfjs/pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js';
    return pdfjs;
  };
  const MAX_MB = 15, MAX_PAGES = 300;
  // Pick the chunks most related to the question, up to the size the AI allows.
  const pickChunks = (pages, q, max) => {
    const all = pages.map((t, i) => '[Page ' + (i + 1) + ']\n' + t).join('\n\n');
    if (all.length <= max) return { text: all, partial: false };
    const words = [...new Set(q.toLowerCase().match(/[a-z0-9]{3,}/g) || [])];
    const chunks = []; pages.forEach((t, i) => { for (let k = 0; k < t.length; k += 1500) chunks.push({ page: i + 1, text: t.slice(k, k + 1600), idx: chunks.length }); });
    chunks.forEach(c => { const l = c.text.toLowerCase(); c.score = words.reduce((a, w) => a + (l.split(w).length - 1), 0) + (c.page === 1 ? 0.5 : 0); });
    const chosen = []; let size = 0;
    for (const c of [...chunks].sort((a, b) => b.score - a.score)) { if (size + c.text.length + 12 > max) continue; chosen.push(c); size += c.text.length + 12; }
    return { text: chosen.sort((a, b) => a.idx - b.idx).map(c => '[Page ' + c.page + ']\n' + c.text).join('\n\n'), partial: true };
  };
  P.pdf = async (K, _, token) => {
    const { h, show } = K;
    const s = await aiStatus(); if (token !== K.route.token) return;
    let doc = null;
    const file = h('input', { type: 'file', accept: 'application/pdf,.pdf', 'aria-label': 'Choose a PDF' });
    const info = h('div', { 'aria-live': 'polite' }), out = h('div', { 'aria-live': 'polite' });
    const q = h('textarea', { rows: 2, maxlength: 800, placeholder: 'Ask a question about the document', 'aria-label': 'Your question', disabled: true });
    const askBtn = h('button', { type: 'button', disabled: true }, 'Ask');
    const quick = h('div', { class: 'chips' }, [['Summarise', 'Summarise this document in plain words: what it is, its main points and any conclusions.'], ['Key information', 'List the most important facts, figures, dates, names, obligations and deadlines in this document, with page numbers.'], ['Explain the hard parts', 'Find the most complicated or technical sections and explain each one simply, with page numbers.']].map(([t, v]) => h('button', { type: 'button', class: 'chip', disabled: true, onclick: () => { q.value = v; run(); } }, t)));
    const enable = on => { q.disabled = askBtn.disabled = !on || !s.ready; quick.querySelectorAll('button').forEach(b => { b.disabled = !on || !s.ready; }); };
    file.addEventListener('change', async () => {
      const f = file.files[0]; doc = null; enable(false); out.replaceChildren();
      if (!f) return;
      if (f.type && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { info.replaceChildren(h('p', { class: 'err' }, 'That is not a PDF file.')); return; }
      if (f.size > MAX_MB * 1048576) { info.replaceChildren(h('p', { class: 'err' }, 'That PDF is larger than ' + MAX_MB + ' MB.')); return; }
      info.replaceChildren(h('p', { class: 'loading' }, 'Reading the PDF on this device…'));
      try {
        const buf = new Uint8Array(await f.arrayBuffer());
        if (String.fromCharCode(...buf.slice(0, 5)) !== '%PDF-') throw new Error('That file is not a valid PDF.');
        const lib = await loadPdf();
        const pdf = await lib.getDocument({ data: buf, isEvalSupported: false, disableFontFace: true }).promise;
        if (pdf.numPages > MAX_PAGES) throw new Error('That PDF has ' + pdf.numPages + ' pages. The limit is ' + MAX_PAGES + '.');
        const pages = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const pg = await pdf.getPage(i), tc = await pg.getTextContent();
          pages.push(tc.items.map(it => (it.str || '') + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim());
          if (i % 10 === 0) info.replaceChildren(h('p', { class: 'loading' }, 'Reading page ' + i + ' of ' + pdf.numPages + '…'));
          if (token !== K.route.token) return;
        }
        const chars = pages.reduce((a, p) => a + p.length, 0);
        if (chars < 20) throw new Error('This PDF has no readable text. It may be scanned pictures of pages, which this tool cannot read yet.');
        doc = { name: f.name.slice(0, 120), pages, chars };
        info.replaceChildren(h('p', null, '✓ ', h('b', null, doc.name), ' · ' + pages.length + ' pages · ' + chars.toLocaleString('en-US') + ' characters of text. Read on this device.'),
          h('details', null, h('summary', null, 'Show the extracted text'), h('pre', { class: 'pdftext' }, pages.map((t, i) => '— Page ' + (i + 1) + ' —\n' + t).join('\n\n').slice(0, 200000))));
        enable(true);
      } catch (e) { info.replaceChildren(h('p', { class: 'err' }, /password/i.test(e.message) ? 'This PDF is password-protected. Remove the password and try again.' : e.message)); }
    });
    const run = async () => {
      if (!doc || askBtn.disabled) return;
      const question = q.value.trim(); if (!question) return;
      const pick = pickChunks(doc.pages, question, Math.max(4000, s.max - 1200));
      askBtn.disabled = true; out.replaceChildren(h('p', { class: 'loading' }, 'Reading and answering…'));
      try {
        const r = await ask({ mode: 'pdf', name: doc.name, question, document: pick.text });
        out.replaceChildren(h('section', { class: 'card' }, h('h3', null, question.length > 90 ? 'Answer' : question), render(h, r.text),
          pick.partial ? h('p', { class: 'sub' }, 'The document is long, so only the parts most related to your question were sent. Ask about a specific section for more detail.') : null,
          h('div', { class: 'pager' }, copyBtn(h, () => r.text)), leftNote(h, r.left)));
      } catch (e) { out.replaceChildren(K.fail(e)); }
      askBtn.disabled = false;
    };
    askBtn.addEventListener('click', run);
    show(K.back(), h('h1', null, 'AI PDF assistant'), h('p', { class: 'sub' }, 'Upload a PDF and ask questions about it. The file is read on your device and never uploaded or stored; only the text needed for each answer is sent to the AI. Up to ' + MAX_MB + ' MB and ' + MAX_PAGES + ' pages.'),
      ...(s.ready ? [] : [offCard(h, s)]),
      h('section', { class: 'card' }, h('h2', null, '1. Choose a PDF'), file, info),
      h('section', { class: 'card' }, h('h2', null, '2. Ask'), quick, h('div', { class: 'chatin' }, q, askBtn), out),
      h('p', { class: 'sub' }, SAFE + ' Do not upload documents that contain passwords, seed phrases or keys.'),
      help(h, 'Choose a PDF. It is read in your browser and the text appears under "Show the extracted text".', 'Tap Summarise, Key information or Explain the hard parts, or type your own question.', 'Scanned PDFs (pictures of pages) have no text to read, so they cannot be used yet.'));
  };

  // ---------- 12. AI research assistant ----------
  P.research = async (K, _, token) => {
    const { h, show } = K;
    const s = await aiStatus(); if (token !== K.route.token) return;
    const topic = h('input', { type: 'text', maxlength: 400, placeholder: 'e.g. How the Lightning Network routes payments', disabled: !s.ready });
    const depth = h('select', { disabled: !s.ready }, h('option', { value: 'brief' }, 'Short overview'), h('option', { value: 'deep' }, 'Detailed'));
    const web = h('input', { type: 'checkbox', checked: s.web, disabled: !s.web });
    const out = h('div', { 'aria-live': 'polite' });
    const go = h('button', { type: 'button', disabled: !s.ready, onclick: async () => {
      const t = topic.value.trim(); if (t.length < 3) { out.replaceChildren(h('p', { class: 'err' }, 'Type a topic.')); return; }
      go.disabled = true; out.replaceChildren(h('p', { class: 'loading' }, web.checked ? 'Searching and writing…' : 'Writing…'));
      try {
        const r = await ask({ mode: 'research', topic: t, depth: depth.value, web: web.checked });
        out.replaceChildren(h('section', { class: 'card' }, h('p', { class: 'tag ' + (r.web ? 'ok' : 'warn') }, r.web ? 'Written after a live web search. Sources are the pages the AI opened; check them.' : 'AI-written background from general knowledge. No web search was done, and no sources were checked.'),
          h('h2', null, t), render(h, r.text, ['Overview', 'Key findings', 'Important concepts', 'Open questions', 'Research questions', 'What to check', 'Sources']),
          h('div', { class: 'pager' }, copyBtn(h, () => t + '\n\n' + r.text)), leftNote(h, r.left)));
      } catch (e) { out.replaceChildren(K.fail(e)); }
      go.disabled = false;
    } }, 'Research');
    show(K.back(), h('h1', null, 'AI research assistant'), h('p', { class: 'sub' }, 'A structured overview of any topic: key findings, important concepts and questions to explore.'),
      ...(s.ready ? [] : [offCard(h, s)]),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', { style: 'grid-column:1/-1' }, 'Topic', topic), h('label', null, 'Length', depth)),
        h('label', { class: 'check' }, web, ' Search the web first', s.web ? '' : ' (not available on this server: answers come from general knowledge)'), h('p', null, go)), out,
      help(h, 'Type a topic and tap Research.', 'Without web search, the answer is background from the AI\'s general knowledge, with a list of claims to check. It does not invent sources.', 'With web search, the sources listed are pages the AI actually opened.'));
  };

  // ---------- 13. AI writing assistant ----------
  P.write = async (K, _, token) => {
    const { h, show } = K;
    const s = await aiStatus(); if (token !== K.route.token) return;
    const kind = h('select', null, [['article', 'Article'], ['blog', 'Blog post'], ['social', 'Social media post'], ['x', 'X post (280 characters)'], ['project', 'Project description'], ['technical', 'Technical explanation'], ['email', 'Professional email'], ['docs', 'Documentation']].map(([v, t]) => h('option', { value: v }, t)));
    const toneSel = h('select', null, ['clear', 'friendly', 'formal', 'confident', 'simple'].map(v => h('option', { value: v }, v[0].toUpperCase() + v.slice(1))));
    const len = h('select', null, [['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']].map(([v, t]) => h('option', { value: v, selected: v === 'medium' }, t)));
    const notes = h('textarea', { rows: 6, maxlength: 3000, placeholder: 'What should it say? Paste notes, facts and links. The AI keeps to your facts and marks anything missing as [add: …].', 'aria-label': 'Your notes' });
    const out = h('div', { 'aria-live': 'polite' }), count = h('span', { class: 'sub' }, '0 / 3000');
    notes.addEventListener('input', () => { count.textContent = notes.value.length + ' / 3000'; });
    let last = '', n = 0;
    const run = async variant => {
      const b = notes.value.trim(); if (b.length < 5) { out.replaceChildren(h('p', { class: 'err' }, 'Type what it should be about.')); return; }
      gen.disabled = true; out.replaceChildren(h('p', { class: 'loading' }, 'Writing…'));
      try {
        const r = await ask({ mode: 'write', kind: kind.value, tone: toneSel.value, length: len.value, brief: b, variant: variant ? ++n : 0 });
        last = r.text;
        const words = last.split(/\s+/).filter(Boolean).length;
        out.replaceChildren(h('section', { class: 'card' }, h('div', { class: 'aiout write' }, last.split(/\n/).map(l => l.trim() ? h('p', null, l) : null)),
          h('p', { class: 'sub' }, words + ' words · ' + last.length + ' characters' + (kind.value === 'x' && last.length > 280 ? ' · longer than 280, trim before posting' : '')),
          h('div', { class: 'pager' }, copyBtn(h, () => last), h('button', { type: 'button', class: 'alt small', onclick: () => run(true) }, 'Try another version')), leftNote(h, r.left)));
      } catch (e) { out.replaceChildren(K.fail(e)); }
      gen.disabled = !s.ready;
    };
    const gen = h('button', { type: 'button', disabled: !s.ready, onclick: () => run(false) }, 'Write it');
    show(K.back(), h('h1', null, 'AI writing assistant'), h('p', { class: 'sub' }, 'Turn your notes into an article, post, email or documentation. Check facts before you publish.'),
      ...(s.ready ? [] : [offCard(h, s)]),
      h('section', { class: 'card' }, h('div', { class: 'calc' }, h('label', null, 'Type', kind), h('label', null, 'Tone', toneSel), h('label', null, 'Length', len)), notes, count, h('p', null, gen)), out,
      help(h, 'Choose what to write and the tone, then paste your notes.', 'The AI keeps to your facts. Where something is missing it writes [add: …] for you to fill in.', 'Tap "Try another version" for a different draft.'));
  };

  window.KXT.LIST.push(
    ['assistant', 'Krutez AI assistant', 'Ask anything about Bitcoin, wallets, fees, markets and security.'],
    ['pdf', 'AI PDF assistant', 'Upload a PDF, then ask questions, get a summary or key facts.'],
    ['research', 'AI research assistant', 'A structured overview of any topic, with what to check.'],
    ['write', 'AI writing assistant', 'Articles, posts, emails and docs from your notes.']
  );
})();
