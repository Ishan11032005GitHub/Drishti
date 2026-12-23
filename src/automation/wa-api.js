'use strict';
/* Outgoing WhatsApp Cloud API messages for automated journeys (templates + free text). */
const { readConfig } = require('../channels/whatsapp');

// Indian numbers by default: 10 digits → 91XXXXXXXXXX. Returns '' when it can't be a WhatsApp number.
function normalizePhone(raw, defaultCountry = '91') {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (!d) return '';
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = defaultCountry + d.slice(1);
  else if (d.length === 10) d = defaultCountry + d;
  return /^\d{10,15}$/.test(d) ? d : '';
}

function createWaApi({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  async function post(body) {
    const cfg = readConfig(env);
    if (!cfg.token || !cfg.phoneId) throw Object.assign(new Error('WhatsApp is not configured'), { code: 'WA_NOT_CONFIGURED' });
    const res = await fetchImpl(`https://graph.facebook.com/${cfg.version}/${cfg.phoneId}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...body }), signal: AbortSignal.timeout(15000) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`WhatsApp ${res.status}: ${out.error?.message || ''}`.trim()), { status: res.status, code: out.error?.code });
    return out;
  }
  const text = (to, body) => post({ to, type: 'text', text: { preview_url: true, body: String(body).slice(0, 4000) } });
  /* params: body text values in order; urlSuffix: value for a template's dynamic URL button (index 0). */
  function template(to, name, params = [], urlSuffix = null) {
    const components = [];
    if (params.length) components.push({ type: 'body', parameters: params.map(v => ({ type: 'text', text: String(v ?? '').replace(/[\n\t]+/g, ' ').replace(/ {4,}/g, '   ').slice(0, 900) || '-' })) });
    if (urlSuffix) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(urlSuffix).slice(0, 2000) }] });
    return post({ to, type: 'template', template: { name, language: { code: env.WHATSAPP_TEMPLATE_LANG || 'en' }, components } });
  }
  return { text, template, configured: () => readConfig(env).enabled };
}

module.exports = { createWaApi, normalizePhone };
