(() => {
  const $ = (s) => document.querySelector(s);
  const history = [];
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body || {}) })
    .then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

  // Minimal, safe formatting: **bold**, "- " bullets, line breaks.
  function render(el, text) {
    el.replaceChildren();
    let list = null;
    for (const line of String(text).split('\n')) {
      const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
      const target = bullet ? (list ||= el.appendChild(document.createElement('ul'))).appendChild(document.createElement('li')) : el.appendChild(document.createElement('div'));
      if (!bullet) list = null;
      const content = bullet ? bullet[1] : line;
      content.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
        if (/^\*\*[^*]+\*\*$/.test(part)) { const b = document.createElement('strong'); b.textContent = part.slice(2, -2); target.append(b); }
        else target.append(part);
      });
      if (!content) target.append('\u00a0');
    }
  }
  function add(role, text, meta) {
    const el = document.createElement('div');
    el.className = 'msg ' + role;
    if (role === 'assistant') render(el, text); else el.textContent = text;
    if (meta) { const m = document.createElement('span'); m.className = 'meta'; m.textContent = meta; el.append(m); }
    if (role === 'assistant' && /draft/i.test(text)) {
      const c = document.createElement('button'); c.className = 'ghost copy'; c.textContent = 'Copy';
      c.onclick = () => navigator.clipboard?.writeText(text).then(() => { c.textContent = 'Copied'; });
      el.append(c);
    }
    $('#log').append(el); el.scrollIntoView({ block: 'end', behavior: 'smooth' });
    return el;
  }
  async function ask(text) {
    history.push({ role: 'user', text });
    add('user', text);
    const wait = add('assistant', 'Working on it…');
    $('#ask button').disabled = true;
    const { status, body } = await post('/ops/api/ask', { history });
    wait.remove();
    $('#ask button').disabled = false;
    if (status === 401) return boot();
    const answer = body.ok ? body.answer : (body.error || 'Something went wrong.');
    if (body.ok) history.push({ role: 'assistant', text: answer });
    add('assistant', answer, body.used?.length ? 'Data: ' + [...new Set(body.used)].join(', ') : '');
  }
  async function boot() {
    const me = await fetch('/ops/api/me', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({}));
    $('#login').hidden = !!me.signedIn; $('#app').hidden = !me.signedIn; $('#logout').hidden = !me.signedIn;
    if (me.signedIn) {
      post('/ops/api/social/get', {}).then(({ body }) => body.ok && showSocial(body));
      const missing = [!me.shopify && 'Shopify data', !me.bookings && 'app bookings', !me.ai && 'AI'].filter(Boolean);
      $('#status').textContent = missing.length ? 'Not connected yet: ' + missing.join(', ') + '.' : 'Connected to Shopify, app bookings and AI.';
    } else $('#pw').focus();
  }
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault(); $('#loginError').textContent = '';
    const { body } = await post('/ops/api/login', { password: $('#pw').value });
    if (body.ok) { $('#pw').value = ''; boot(); } else $('#loginError').textContent = body.error || 'Could not sign in.';
  });
  $('#logout').addEventListener('click', async () => { await post('/ops/api/logout'); history.length = 0; $('#log').replaceChildren(); boot(); });
  $('#ask').addEventListener('submit', (e) => { e.preventDefault(); const t = $('#q').value.trim(); if (t) { $('#q').value = ''; ask(t); } });
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#ask').requestSubmit(); } });
  document.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.draft) { $('#q').value = 'Draft a reply to this customer message:\n\n'; $('#q').focus(); return; }
    ask(b.dataset.q);
  }));
  async function report(send) {
    $('#reportOut').textContent = 'Preparing…';
    const { body } = await post('/ops/api/report', { send });
    const r = body.report;
    $('#reportOut').textContent = r ? `${r.day}\nOrders: ${r.orders}\nSales: ${r.sales}\nAverage order: ${r.average}\nTop product: ${r.top}\nLow stock: ${r.lowStock}\nConsultations today: ${r.bookingsToday}` + (send ? `\n\n${body.ok ? 'Sent to ' + body.sent + ' number(s).' : 'Not sent: ' + body.error}` : '') : (body.error || 'Could not prepare the report.');
  }
  // ---- social ----
  let socialDay = null, anyConnected = false;
  const NAMES = { instagram: 'Instagram', x: 'X', linkedin: 'LinkedIn', youtube: 'YouTube' };
  function showSocial(data) {
    const post = data.post;
    if (data.connected) {
      const on = Object.entries(data.connected).filter(([, v]) => v).map(([k]) => NAMES[k]);
      anyConnected = on.length > 0;
      $('#socialInfo').textContent = (on.length ? 'Connected: ' + on.join(', ') : 'No platform connected yet; drafts still work.') + (data.mode === 'auto' ? ' · Publishes by itself each morning.' : ' · You review and publish.');
    }
    $('#socialBody').hidden = !post; $('#socialSave').hidden = !post || post.status === 'published'; $('#socialPublish').hidden = !post || post.status === 'published' || !anyConnected; $('#socialVideo').hidden = !post;
    $('#socialDraft').textContent = post ? 'Rewrite draft' : "Make today's draft";
    if (!post) return;
    socialDay = post.day;
    $('#socialImg').src = '/social/media/' + post.day + '.jpg?t=' + Date.now();
    $('#socialVideo').href = '/social/media/' + post.day + '.mp4';
    document.querySelectorAll('[data-k]').forEach((el) => { el.value = post.copy?.[el.dataset.k] || ''; });
    $('#xCount').textContent = '(' + $('#cap-x').value.length + '/280)';
    const res = Object.entries(post.results || {}).map(([k, r]) => NAMES[k] + ': ' + (r.ok ? 'posted' + (r.privacy && r.privacy !== 'public' ? ' (' + r.privacy + ')' : '') : 'failed – ' + r.error));
    $('#socialOut').textContent = 'Status: ' + post.status + (res.length ? '\n' + res.join('\n') : '');
  }
  async function social(path, body, label) {
    $('#socialOut').textContent = label || 'Working…';
    const { status, body: out } = await post('/ops/api/social/' + path, { day: socialDay, ...body });
    if (status === 401) return boot();
    if (!out.ok) { $('#socialOut').textContent = out.error || 'Something went wrong.'; return; }
    const fresh = await post('/ops/api/social/get', { day: socialDay });
    showSocial(fresh.body);
  }
  $('#cap-x').addEventListener('input', () => { $('#xCount').textContent = '(' + $('#cap-x').value.length + '/280)'; });
  $('#socialDraft').addEventListener('click', () => social('draft', { force: !$('#socialBody').hidden }, 'Calculating today\'s sky and writing the post… (about 30 seconds)'));
  $('#socialSave').addEventListener('click', () => { const copy = {}; document.querySelectorAll('[data-k]').forEach((el) => { copy[el.dataset.k] = el.value; }); social('save', { copy }, 'Saving and redrawing the image…'); });
  $('#socialPublish').addEventListener('click', () => { if (confirm('Publish today\'s post to every connected platform?')) social('publish', {}, 'Publishing…'); });
  $('#preview').addEventListener('click', () => report(false));
  $('#sendReport').addEventListener('click', () => report(true));
  boot();
})();
