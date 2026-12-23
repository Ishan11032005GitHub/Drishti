'use strict';
/* The web chat's own decision rules, loaded verbatim from app.js.
   WhatsApp must behave exactly like the Drishti web chat, so instead of re-implementing these rules we read
   the same functions out of the shipped app.js and run them against a per-conversation state/session pair.
   If app.js changes, WhatsApp follows on the next deploy. */
const fs = require('fs');
const path = require('path');

const SINGLE_LINE = [
  'const NATIVE_IDENTITY_KEYS', 'function nativeIdentityChanged', 'function hasCompleteNative', 'function offsetForTimeZone', 'function requiredBirthContext',
  'function requiresTransitVerification', 'function isAstrologyCorrection', 'const TRANSIT_MONTHS',
  'function requestedTransitPlan', 'function semanticChartContext', 'function semanticHistory',
  'const wantsKundli', 'const isPersonalQuestion', 'const ASK_BIRTH', 'function birthChatIntent', 'function transitRequestBody',
  // the web chat's local reply, used when the reasoning service is unavailable (coherentLocalResponse and what it calls)
  'const tokenize', 'function classify', 'function learnFacts', 'function timelineEventLabel', 'function policyGate',
  'const NICHE_RULES', 'const TOPIC_RULES', 'function selectedQuestionRule', 'function selectedChart',
  'function coherentLocalResponse', 'const ASTRO_URL', 'function fmtMonth', 'function smartFallback',
];
const EXPORTS = ['nativeIdentityChanged', 'hasCompleteNative', 'offsetForTimeZone', 'requiredBirthContext', 'requiresTransitVerification', 'isAstrologyCorrection',
  'requestedTransitPlan', 'semanticChartContext', 'semanticHistory', 'wantsKundli', 'isPersonalQuestion', 'ASK_BIRTH', 'birthChatIntent', 'transitRequestBody', 'coherentLocalResponse'];

function extract(source) {
  const lines = source.split('\n'), out = [];
  for (const head of SINGLE_LINE) {
    const found = lines.filter(line => line.startsWith(head + '(') || line.startsWith(head + '=') || line.startsWith(head + ' '));
    if (found.length !== 1) throw new Error(`web chat logic: expected one "${head}" in app.js, found ${found.length}`);
    const at = lines.indexOf(found[0]);
    if (/[{[]$/.test(found[0])) {   // multi-line block: runs to the closing line at column 0
      const close = lines.findIndex((line, i) => i > at && /^[}\]];?$/.test(line));
      if (close < 0) throw new Error(`web chat logic: end of "${head}" not found in app.js`);
      out.push(lines.slice(at, close + 1).join('\n'));
    } else out.push(found[0]);
  }
  // requestedTransitPlan is extended right after its definition (multi-line block ending in "};").
  const start = lines.findIndex(line => line.startsWith('const baseRequestedTransitPlan='));
  const end = lines.findIndex((line, i) => i > start && line === '};');
  if (start < 0 || end < 0) throw new Error('web chat logic: requestedTransitPlan extension not found in app.js');
  out.push(lines.slice(start, end + 1).join('\n'));
  return out.join('\n');
}

let factory = null;
function load(appJs = path.join(__dirname, '../../app.js')) {
  if (factory) return factory;
  const code = extract(fs.readFileSync(appJs, 'utf8'));
  // eslint-disable-next-line no-new-func
  factory = new Function('state', 'session', 'awaitingBirth', 'window', 'KB', 'POLICY', 'persist',
    `"use strict";\n${code}\nreturn {${EXPORTS.join(',')}};`);
  return factory;
}

/* Bind the web chat's rules to one conversation (the same objects the browser keeps in memory). */
// knowledge.js and consultation-policy.js are browser scripts that set window globals; run them once in a sandbox.
let globals = null;
function browserGlobals() {
  if (globals) return globals;
  const vm = require('vm'), window = {};
  for (const file of ['knowledge.js', 'consultation-policy.js']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), { window });
  globals = { KB: window.JEEVANITI_KNOWLEDGE, POLICY: window.JEEVANITI_POLICY };
  return globals;
}

function bind(conversation) {
  const make = load(), { KB, POLICY } = browserGlobals(), session = conversation.session;
  session.facts = session.facts || {}; session.topics = session.topics || {}; session.memory = session.memory || { statements: [] };
  return make(conversation.state, session, Boolean(conversation.awaitingBirth), { DrishtiPrediction: require('../../prediction-evidence') }, KB, POLICY, () => {});
}

module.exports = { bind, extract, load };
