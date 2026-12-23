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
];
const EXPORTS = ['nativeIdentityChanged', 'hasCompleteNative', 'offsetForTimeZone', 'requiredBirthContext', 'requiresTransitVerification', 'isAstrologyCorrection',
  'requestedTransitPlan', 'semanticChartContext', 'semanticHistory', 'wantsKundli', 'isPersonalQuestion', 'ASK_BIRTH', 'birthChatIntent', 'transitRequestBody'];

function extract(source) {
  const lines = source.split('\n'), out = [];
  for (const head of SINGLE_LINE) {
    const found = lines.filter(line => line.startsWith(head + '(') || line.startsWith(head + '=') || line.startsWith(head + ' '));
    if (found.length !== 1) throw new Error(`web chat logic: expected one "${head}" in app.js, found ${found.length}`);
    out.push(found[0]);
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
  factory = new Function('state', 'session', 'awaitingBirth', 'window',
    `"use strict";\n${code}\nreturn {${EXPORTS.join(',')}};`);
  return factory;
}

/* Bind the web chat's rules to one conversation (the same objects the browser keeps in memory). */
function bind(conversation) {
  const make = load();
  return make(conversation.state, conversation.session, Boolean(conversation.awaitingBirth), { DrishtiPrediction: require('../../prediction-evidence') });
}

module.exports = { bind, extract, load };
