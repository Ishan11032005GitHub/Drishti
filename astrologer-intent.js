// Shared explicit directory intent: does not require a horoscope or an LLM.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DrishtiAstrologerIntent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function isRecommendation(text) {
    const s = String(text || '').normalize('NFKC').toLowerCase().trim();
    const person = /\b(?:astrologers?|jyotish(?:i)?|jyotishi|pandit(?:ji)?|acharya|astrology (?:expert|consultant|practitioner)s?)\b|ज्योतिषी|ज्योतिषाचार्य|पंडित|आचार्य/u;
    if (!person.test(s)) return false;
    // Identity questions must be answered honestly by the AI, not routed to booking.
    if (/\b(?:are you|r u|are u|you are)\b/.test(s) && !/\b(?:recommend|suggest|book|find|show|connect|contact)\w*\b/.test(s)) return false;
    if (/\b(?:what is|definition|meaning|become|how to become|do astrologers|why do astrologers)\b/.test(s)) return false;
    return /\b(?:recommend\w*|suggest\w*|best|top|human|real|verified|expert|book\w*|find|show|list|available|consult\w*|talk to|speak to|connect\w*|contact|which|who|any|good|names?|jeevan\s*niti|kaun|kaunsa|kaunse|kisko|kise|batao|chahiye|milna|baat|achhe|acche)\b|सुझा|बताओ|बताइए|कौन|अच्छे|मानव|इंसान|मिलना|बात|बुक|परामर्श/u.test(s)
      || /^astrologers?\s*\??$/i.test(s);
  }
  function topicFrom(text) {
    const t=String(text||'').toLowerCase();
    const rules=[
      ['marriage', /marriage|shaadi|vivah|spouse|husband|wife|शादी|विवाह/],
      ['relationship', /relationship|love|breakup|partner|pyaar|प्यार|रिश्त/],
      ['career', /career|job|employment|promotion|naukri|work|करियर|नौकरी/],
      ['business', /business|vyapar|व्यापार/],
      ['money', /money|wealth|finance|paisa|dhan|धन|पैसा/],
      ['education', /education|study|exam|padhai|शिक्षा|पढ़ाई/],
      ['vastu', /vastu|property|home|घर|वास्तु/],
      ['family', /family|children|parents|parivar|परिवार|संतान/],
      ['health', /health|sehat|stress|illness|स्वास्थ्य|सेहत/],
      ['foreign', /foreign|abroad|visa|videsh|विदेश/],
      ['numerology', /numerology|अंक ज्योतिष/],
      ['kundli', /kundli|kundali|horoscope|birth chart|कुंडली/],
    ];
    return rules.find(r=>r[1].test(t))?.[0] || '';
  }
  return { isRecommendation, topicFrom };
});
