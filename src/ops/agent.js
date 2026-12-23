'use strict';
/* Gemini function-calling loop for the ops assistant. Numbers come only from the tools. */
const SYSTEM = `You are the internal operations assistant for Jeevan Niti (jeevaniti.com), an Indian Vedic astrology and spiritual products business (rudraksha, bracelets, crystals, pyrite) that also runs astrologer consultations.
You help the team with: orders and sales, stock, upcoming consultations, and drafting replies to customers.
Rules:
- Get every number, order, product and booking from the tools. Never estimate or invent figures. If a tool fails or is not connected, say so plainly.
- Dates are in India time (IST). Today is {TODAY}. "Yesterday", "this week" (Monday to today) and "this month" are relative to that.
- Use ₹ with Indian digit grouping. Be brief: short lines or bullets, totals first.
- Customer reply drafts: warm, respectful, simple English (or Hinglish if the customer wrote that way), sign off as "Team Jeevan Niti". Never promise refunds, delivery dates or outcomes the data doesn't show; mark anything the team must confirm in [brackets]. Make no health, legal or guaranteed-result claims about products or astrology. Say it is a draft for review.
- Sales reports: period, orders, sales, average order, top products, then anything notable (cancellations, pending payments, low stock).`;

function createAgent({ config, tools, fetchImpl = globalThis.fetch, now = () => Date.now() }) {
  async function call(contents) {
    if (!config.geminiApiKey) throw Object.assign(new Error('The assistant needs GEMINI_API_KEY.'), { code: 'NOT_CONFIGURED' });
    const models = [config.geminiModel, ...String(config.geminiFallbackModels || '').split(',')].map(m => String(m || '').trim()).filter(Boolean);
    let last;
    for (const model of [...new Set(models)]) {
      try {
        const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(60000), headers: { 'x-goog-api-key': config.geminiApiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM.replace('{TODAY}', tools.istDate(now())) }] }, contents, tools: [{ functionDeclarations: tools.declarations }], generationConfig: { temperature: 0.3, maxOutputTokens: 4096 } }) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error?.message || `Gemini ${res.status}`);
        const content = body.candidates?.[0]?.content;
        if (!content?.parts) throw new Error('Empty answer');
        return content;
      } catch (error) { last = error; }
    }
    throw last;
  }

  /* history: [{role:'user'|'assistant', text}] — returns { answer, used: [tool names] } */
  async function ask(history) {
    const contents = history.slice(-12).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.text || '').slice(0, 6000) }] }));
    const used = [];
    for (let step = 0; step < 6; step += 1) {
      const content = await call(contents);
      contents.push({ role: 'model', parts: content.parts });   // keep thought signatures intact
      const calls = content.parts.filter(p => p.functionCall);
      if (!calls.length) return { answer: content.parts.map(p => p.text || '').join('').trim() || 'No answer.', used };
      const responses = [];
      for (const { functionCall: fc } of calls) {
        used.push(fc.name);
        let result;
        try { result = tools.impl[fc.name] ? await tools.impl[fc.name](fc.args || {}) : { error: `Unknown tool ${fc.name}` }; }
        catch (error) { result = { error: error.message }; }
        responses.push({ functionResponse: { name: fc.name, response: { result } } });
      }
      contents.push({ role: 'user', parts: responses });
    }
    return { answer: 'That needed too many steps. Please ask a narrower question.', used };
  }
  return { ask };
}

module.exports = { createAgent, SYSTEM };
