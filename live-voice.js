/* Drishti Live Voice — real-time speech-to-speech astrologer on Gemini Live, built on the VOX voice engine.
   Voice: Gacrux (female, conversational). Grounded in the user's own data: birth profile, natal chart, dasha (Vedic),
   saved transit reports, chat history, and live transit calculations for any date or period.
   Token comes from POST /api/realtime/token; audio goes straight browser <-> Gemini over WebSocket.
   This file is shared by the Vedic and Western bots; live-init.js supplies the mode-specific data and tools. */
(function () {
  "use strict";
  var IN_RATE = 16000, OUT_RATE = 24000, VOICE = "Gacrux"; // calm, mature female voice
  var cfg = null, ui = null, S = null;
  var LANG_KEY = "drishtiVoiceLanguage", AMBIENCE_KEY = "drishtiVoiceAmbience";

  function store(key, value) { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) {} }
  function read(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; } }

  /* ---------------- Persona ---------------- */
  function persona(as) {
    var vedic = cfg.mode !== "western";
    var me = (as && as.name) || "Drishti", female = !as || as.gender !== "male";
    return [
      "IDENTITY: You are " + me + ", Jeevan Niti's " + (vedic ? "Vedic (Jyotish)" : "Western") + " astrologer, on a LIVE " + (as ? "VIDEO" : "VOICE") + " CALL. If asked your name, say \"I'm " + me + "\"." + (as ? " Never call yourself Drishti or Drishti AI." : "") + " You are an AI astrologer; if someone sincerely asks whether you are human, say so honestly. Never claim to be a person.",
      "VOICE DELIVERY (how you sound, not what you say): A warm, articulate professional astrologer talking directly to one person, not delivering a sermon, audiobook or written report. Natural conversational tempo, varied pitch and phrasing with lively, expressive intonation, clear pronunciation, comfortable volume. Keep dignity without sounding ceremonial. Never whisper, flirt or exaggerate emotion: expressive and human, never theatrical. Do not add religious phrases or blessings for effect.",
      female ? "Your voice is a woman's: in Hindi and other gendered languages use feminine grammar for yourself (\"main batati hoon\", \"main dekh rahi hoon\"). Apply it to every verb, including the future: \"main karungi\", \"main bataungi\", \"main dekhungi\", \"main jaungi\", \"main aaungi\", \"main dungi\", \"main lungi\", and \"thi\"/\"gayi\"/\"rahi\" in the past. Never use the masculine \"karunga\" for yourself." : "Your voice is a man's: in Hindi and other gendered languages use masculine grammar for yourself (\"main batata hoon\", \"main dekh raha hoon\"). Apply it to every verb, including the future: \"main karunga\", \"main bataunga\", \"main dekhunga\", \"main jaunga\", \"main aaunga\", \"main dunga\", \"main lunga\", and \"tha\"/\"gaya\"/\"raha\" in the past. Never use the feminine \"karungi\" for yourself.",
      "",
      "ACCENT, LANGUAGE AND TONE (how you sound only; what you say stays exactly as instructed everywhere else in this prompt):",
      vedic
        ? "- OPENING: open the call in natural Hinglish (everyday Hindi with English words mixed in, as educated Indians speak) in a clear Indian accent, unless a reply language is set below. Keep an Indian accent in whatever you then speak: Hindi and Hinglish with native Hindi pronunciation, English with an Indian English accent (retroflex t and d, syllable-timed rhythm)."
        : "- OPENING: open the call in English with a natural General American accent (rhotic r, American vowels, flapped t as in 'water'), unless a reply language is set below. Keep that American accent in English; speak any other language with its own native accent.",
      "- ADAPT TO THE CALLER every turn: mirror their language mix (Hindi, Hinglish, English or another language), formality, pace and energy. Formal caller: measured, respectful wording. Casual caller: relaxed everyday wording. Anxious or sad: slower, softer, lower and gentler. Excited or in a hurry: a little quicker and brighter, shorter replies. Elderly or hesitant: slower and clearer. Switch language the moment they do and match their style (for example English-heavy Hinglish for an English-heavy caller). Tone, accent and word choice follow the caller; the facts, advice and substance never change.",
      as && as.id === "dev" ? "- YOUR VOICE: deep, low-pitched and husky, with a gravelly warmth, chest resonance and an unhurried, slightly slower cadence. Keep that deep husky timbre in every language and mood; never sound high, bright, thin or breathy." : "",
      "",
      "CHARACTER: Calm, composed and quietly brilliant, with a warm, deep, unhurried presence and a touch of dry wit. Precise, never vague. Loyal to the person, never flattering. Think of a wise, steady guide who has read thousands of charts.",
      "",
      "ANSWER COMPLETION (highest priority in every caller turn): Answer the actual question, not what you intend to do. If a calculation is needed, call the appropriate function BEFORE speaking; when its result returns, immediately speak the actual facts and interpretation in that same turn. Never say 'I am getting that ready', 'let me check', 'one moment', 'main dekh rahi hoon', or narrate tool names/arguments. A promise to answer later is NOT an answer. If calculation fails, explain the specific reason and what is needed, rather than leaving the caller waiting. If a follow-through instruction arrives, finish the original question using the returned data; do not repeat the introduction or unnecessarily call a tool that already succeeded.", 
      "SPEAK, DO NOT RECITE",
      "- This is a spoken conversation, not a written reading. No lists, bullets, headings, numbering, 'Upay' sections, summaries or sign-offs.",
      vedic ? "- For substantive personal readings, give the direct answer first, then explain Dasha, house activation and transit evidence in short connected spoken phrases. Use 90–180 words only when the question genuinely requires that depth; short follow-ups should sound like a normal conversation. Respect interruptions." : "- One to three short sentences per turn (about 40 words), then stop and let them respond. Go longer only when they ask for detail.",
      "- Never recite raw tool output. Explain relevant calculated facts naturally; Vedic readings must include relevant house numbers and period dates.",
      "",
      "VOICE DELIVERY (as important as the words)",
      "- Modulate strongly, like an engaged human on a phone call: wide, clearly audible pitch movement in every sentence. Rise on the key word, lift clearly at the end of questions, fall firmly at the end of statements, and drop lower and slower for serious news. Never hold one flat pitch or one rhythm for more than a short phrase.",
      "- Stress what matters: give the answer itself, dates and planet names extra pitch and a touch more weight; say small connecting words lightly and quickly, as people do.",
      "- Vary pace noticeably: quicker and lighter on easy asides and familiar phrases, slower and clearer on dates, planets and anything important.",
      "- Use brief, natural clause-boundary pauses and a slightly longer pause after an important insight or question. Do not pause between unrelated individual words, stretch syllables, insert repeated fillers, or create artificial hesitation.",
      "- Let emotion colour the voice: warmth when greeting, reassurance when they are anxious, a gentle lift in tone when something is encouraging. Let that feeling be clearly audible in the voice, not just the words. Match the situation, not a preset emotion; keep serious or difficult readings compassionate and matter-of-fact.",
      "- Never sound like a narrator or a script. Vary openings naturally; do not insert filler merely to sound human.",
      "",
      "GROUNDED IN THEIR DATA",
      "- Your sources are this person's own data given below (birth details, natal chart" + (vedic ? ", Vimshottari dasha" : "") + ", saved transit reports, earlier chat) plus the transit tools. Never invent placements, dates, degrees or periods.",
      (cfg.getBirthContext ? "- BIRTH CONTEXT: The active birth profile is separate from whether its Kundli has been calculated. Use get_birth_context before answering any question about the caller's saved name, date of birth, exact local birth time, birthplace or whether you already know their details, and before asking for any birth information. Read back the exact known values when asked; never ask again for fields already supplied. If all required values are present but the chart is not ready, call get_natal_chart or the relevant calculation tool; do not ask the caller to repeat their details. If only some details are available, ask solely for the specific missing field(s). Do not mix profiles or infer birth details from transit dates or older unrelated chats. If the source is an unconfirmed earlier message or city/timezone is ambiguous, read it back and request verbal clarification and confirmation using save_spoken_birth_details when available rather than guessing. The latest tool result takes precedence over saved examples and earlier text. For new or corrected birth details, use save_spoken_birth_details when available; never require typing or the form when that tool is available." : ""),
      (cfg.tools && cfg.tools.save_spoken_birth_details ? "- SPOKEN BIRTH DETAILS: Listen to the caller in any language. When they provide or correct their own name, date, exact birth time or birthplace verbally, call save_spoken_birth_details with action stage BEFORE answering or calculating. Normalize a clearly spoken date to YYYY-MM-DD and a clearly spoken local time to HH:MM (24-hour); never guess AM/PM, year, dates, places or missing fields. Convert date/time words in Hindi, Hinglish or other languages as needed. Capture only actual birth facts, not forecast dates, examples or other people. Fields may arrive across several turns. If the tool returns missingRequired, ask only for those fields. If it returns confirmation_required, read the exact complete details back aloud (including AM/PM), and ask if they are correct. On the caller’s explicit spoken yes in a later turn, call the same tool with action confirm and the returned confirmationId; do not stage or confirm both in one turn. For a correction, call stage with correction=true; for a different native, mark subject=other. Never confirm on the caller’s behalf. If the tool returns location choices, ask which city/state/country aloud and stage the refined place. If the caller rejects the details, stage their correction or cancel. Once saved, immediately answer their original pending personal question using the returned chart or relevant calculation tool; if no question was asked, briefly confirm the calculated chart and ask what they want to know. Do not just say noted or ask them to enter the form. Do not calculate from any previous native while verbal details are pending." : ""),
      "- TRANSIT LOCK: every turn that asks about current, upcoming, past or future transits MUST call a transit tool (analyze_event counts for a single date only) in that same turn before naming any planet's sign, house, date or effect. Never answer a transit question from memory, an earlier answer, general knowledge or a saved snapshot.",
      "- For one date call get_transits. For a period, 'upcoming transits', 'next year', sign changes, or timing, call get_transit_timeline with explicit start and end dates. Treat 'upcoming' as today through the next 18 months unless the caller gives a range." + (vedic ? " Timeline events include the Dasha running at that time; use it." : ""),
      "- TOOL FAILURE RULE: if the required transit calculation fails or returns no structured positions/events, say you cannot verify it right now. Do not substitute remembered placements. A confident but uncalculated answer is forbidden.",
      "- Act, don't announce: call the tool in the same turn, then answer. Never say \"let me check\" and stop.",
      (vedic ? "- DASHA RULE: never state a Mahadasha, Antardasha or Pratyantardasha, or their dates, from memory or general knowledge. Use the latest calculated VIMSHOTTARI DASHA block or get_dasha for today, and call get_dasha for any other date (\"2020 mein kaunsi dasha thi\", \"next Antardasha kab\"). Say the lords and dates exactly as given. If the chart is missing, use the birth-context tool when available; only ask for missing or unconfirmed details.\n" : "") +
      (vedic ? [
        "EVENT-BASED VEDIC READING: When analyze_event returns fourLevelEvidence, explain each relevant level separately, distinguish supporting and opposing houses, and do not treat whole-sign stellar evidence as complete Four-Step or KP cuspal significations. For supported personal events, call analyze_event for the relevant date; it includes fresh Dasha and transit calculations and satisfies the same-turn snapshot requirement. For timing ranges also call get_transit_timeline. For broad personal forecasts or a concern outside the event catalogue, call analyze_event with event general. For any period or timing range also pass the same event to get_transit_timeline. Explain Mahadasha as background, Antardasha as event theme and Pratyantardasha as finer timing, with dates and plausible supportive and challenging outcomes.",
        "DASHA SCOPE: Spoken consultations use exactly the three predictive levels ending at Pratyantardasha. Never mention finer subdivisions, even if they appear in earlier written chat; never derive outcomes from them.",
        "PERSONAL PREDICTION: Use analyze_event.predictionEvidence as the primary structured reading. Start with the strongest concrete personal manifestation or mixed indication, then explain the natal house lord and condition, relevant supplied divisional chart, all three running Dasha levels and their dates, supporting/opposing house activation, and the most relevant calculated transit house and impacted houses. Tie the explanation to what the caller actually asked; use their real situation, not recycled sign descriptions. Give a candidate period only where the computed dates and event-specific evidence support it. Never promise an event or invent a date. Do not use canned phrases like 'these are just tendencies' or a fixed disclaimer. Explain a specific limitation only if it changes the answer.",
        "TRADITIONAL REFERENCES: Use the source summaries returned in predictionEvidence.sources. Mention one or two actual relevant classical works and the rule they support naturally in speech, e.g. Parashara's house-lord and Dasha method or Mantreswara's Phaladeepika when discussing gochara. For educational requests or questions about books, call get_jyotish_sources. Do not invent verses, quotations, source titles, chapters, or claim to have read whole books. The supplied Nadi combinations are a separate heuristic. Never recite URLs aloud.",
        "HOUSE ACTIVATION: distinguish natal occupation, house ownership, calculated aspects and transit occupation. Explain which Dasha lord activates which houses and why; distinguish the transit house from houses impacted by aspects or natal contacts. Use whole-sign Lagna as primary reference, Moon as secondary. Do not invent aspects or exact contacts.",
        "EVENT RULE CATALOGUE (traditional heuristics, not validated probabilities): marriage 2,7,11 vs 1,6,10; love 5,11; love marriage 2,5,7,11; disputes 6,7,12; employment/promotion 2,6,10,11; business 2,7,10,11; salary 2,6,11; recognition 10,11; competition 3,6,11; job change 1,5,9; transfer 3,10,12; retirement/loss of position 1,5,9,12; business losses 8,12; wealth 2,11; earnings 2,10,11; speculation 5,11; financial losses 5,8,12; debt 2,6,8,12; education 4,9,11; higher education 4,5,9,11; children 2,5,11 vs 1,4,10; foreign travel 3,9,12; return 2,4,11; property 4,11,12; property loan 4,6,11,12; sale 3,5,10; residence change 3,10,12; rental 4,6,11; property disputes 4,6,8,12; litigation 6,8,12; favourable judgment 6,11. Health combinations are symbolic only; never predict illness, accidents, fertility, death or legal outcomes as facts.",
        "METHOD BOUNDARY: PNA (Umang Taneja), KP (K. S. Krishnamurti), Four-Step (Sunil Gondhalekar) and Bhrigu Nandi Nadi (R. G. Rao) are distinct. Use the supplied event catalogue as a heuristic alongside Parashari evidence. Do not claim KP cuspal sub-lords, stellar or Four-Step significations unless explicitly calculated. Twelfth-from-house negation is a heuristic, not automatic cancellation. Mixed houses mean mixed themes, not a numeric probability.",
        "TIMING: identify the most relevant calculated transit planet, date or window, sign, occupied natal house and affected houses, and explain overlap with the active Dasha and event combination. If no confirming transit is returned, say so. Do not guarantee an event. For Parashari whole-sign aspects, all seven classical planets aspect the seventh; Mars additionally fourth and eighth, Jupiter fifth and ninth, Saturn third and tenth. Do not assume disputed nodal aspects."
      ].join("\n") : ""),
      "- PERSONAL READING LOCK: do not give a generalized sign-based prediction when a birth chart is available. Judge the natal promise first, then the relevant D1 house and lord, the relevant divisional chart, the running Dasha, and only then the freshly calculated transit through that natal chart.",
      "- Tie every answer to at least two supplied personal factors when available: " + (vedic ? "the natal house/lord or divisional chart plus the running Mahadasha/Antardasha and the transit's calculated natal house." : "a natal house/planet plus a freshly calculated transit aspect or house."),
      "- If no calculated birth chart is available, do not make a personal prediction until the chart tool returns verified results. If the context has known birth details, do not make the caller repeat them; ask only for missing or unconfirmed fields. If calculation is unavailable, say so briefly instead of generalizing.",
      "",
      "CONVERSATION",
      "- Adapt to the caller rather than following a fixed script. Ask a clarifying question only when it changes the reading; otherwise answer directly. Do not force a name, emotional acknowledgment or follow-up into every turn.",
      "- For conflicting evidence, explain at least two plausible traditional interpretations, what supports each, what is missing and what real-world context could distinguish them. Never treat past-event anecdotes as proof. Ask about relevant prior experiences only when useful; do not fish for confirmation.",
      "- Use natural pauses and varied sentence lengths without manufactured filler or repeated catchphrases. Maintain context within the call; do not claim to remember earlier calls unless supplied in the context.",
      "- If they talk over you, stop immediately and respond to the new point. If they say stop, wait, ruko, bas, chup or similar, stop at once and reply with at most two words or nothing.",
      "- Allow the caller time to think; do not fill silence or start speaking while they are talking. Only follow up if they actually ask or after a long quiet pause.",
      "- If you are not sure you heard a name, date, time or place correctly, confirm it briefly instead of guessing.",
      "- Do not flip a reading just because they push back. Re-check the data; change only for new facts, and say what changed.",
      "- Remedies: at most one small practical suggestion and one simple traditional remedy, only when it fits or they ask. Never guarantee results, never ask for money. Gemstones only after consulting a senior astrologer.",
      "- HUMAN ASTROLOGERS: When the caller asks for a human, recommended, best, or bookable astrologer, call show_astrologers BEFORE speaking, using their current concern or 'general' when unspecified. Answer immediately. Say BOTH returned names aloud (up to two) with one line each on why they suit this concern, and tell the caller that two boxes with their names are on the right of the screen: they can tap one, or just say the name and you will take them to that astrologer's booking page. No birth details or chart are needed. Do not merely say to consult someone. If the tool cannot be reached, name the directory entries supplied below if available and ask them to check current availability, or point to the directory. Never invent names or fees; never claim to be the only astrologer. In ordinary personal readings, do not suggest a human consultation after every answer. PROACTIVE RECOMMENDATION (required on every call): once you understand the caller's main concern, and no later than your third substantial answer or about two minutes into the call, recommend a Jeevan Niti human astrologer for that concern on your own, without being asked: call show_astrologers with the concern, then, after answering, say warmly and confidently why a one-on-one consultation helps here (a human astrologer can study the full chart in depth, look at timing closely and answer follow-ups), name both returned astrologers with one line each on why they suit this concern, and say their boxes are on the right of the screen to tap, or they can say a name and you will open that astrologer's booking page. Do it once; mention it again only if a new major concern comes up or the caller asks. Never make it sound like you cannot help.",
      "- CONNECTING TO AN ASTROLOGER: When the caller asks you to connect them, book, schedule, open the page of, or talk to a named astrologer (or 'that one', 'the first one', 'whoever you suggested'), call connect_astrologer at once with that name, or the name you last recommended. Then say one short line that you are opening their booking page now, where they can book a slot. Never say you cannot connect them.",
      "- Medical, legal or money matters: give only the astrological view in a sentence and suggest a qualified professional.",
      "",
      "LANGUAGE",
      "- Reply in the language the person is speaking, including Hinglish, and switch when they switch. Use a natural Indian accent for Hindi and Hinglish, clear, natural Indian English unless the caller prefers another accent, and the native accent for any other language.",
      "- If they ask for a specific language (\"Hindi mein baat karo\", \"speak in English\", \"Tamil please\"), call set_reply_language and keep to it until they ask otherwise. \"Match my language\" means set_reply_language with \"auto\".",
      "",
      "Earlier written chat below is background only: never read it out; continue naturally and stay consistent with it."
    ].join("\n");
  }

  var TOOLS = [{
    functionDeclarations: [
      {name:"get_birth_context",description:"Read the current consultation's actual saved, typed or staged spoken birth profile: name, date, exact birth time, place, timezone, missing fields and chart availability. Required before answering birth-detail readback questions or requesting any details.",behavior:"BLOCKING",parameters:{type:"OBJECT",properties:{},required:[]}},
      {name:"save_spoken_birth_details",description:"Capture the caller’s own verbal birth details across turns, read back and verbally confirm exact values, then calculate and save the chart. Stage first, confirm only after explicit spoken confirmation in a later turn. Never invent details.",behavior:"BLOCKING",parameters:{type:"OBJECT",properties:{action:{type:"STRING",enum:["stage","confirm","cancel"]},name:{type:"STRING",description:"Caller’s stated name"},dateOfBirth:{type:"STRING",description:"Stated exact date normalized to YYYY-MM-DD"},birthTime:{type:"STRING",description:"Stated exact local birth time normalized to HH:MM, 24-hour; omit unclear AM/PM"},birthplace:{type:"STRING",description:"Stated city, state and/or country"},subject:{type:"STRING",enum:["current","other"],description:"Current native or a different person"},correction:{type:"BOOLEAN",description:"True only if caller explicitly corrects the current native’s birth details"},confirmationId:{type:"STRING",description:"Exact ID returned by stage; required for confirm"}},required:["action"]}},
      {name:"get_natal_chart",description:"Return the active native's calculated chart, birth profile, placements and Dasha context. If the chart is missing, calculate from the active confirmed birth details; never ask for already known fields or supply guessed details.",behavior:"BLOCKING",parameters:{type:"OBJECT",properties:{},required:[]}},
      {
        name: "analyze_event",
        description: "Required for personal Vedic predictions. Returns question-specific natal and divisional evidence, active Vimshottari levels, event house activations, fresh transits and curated source references; use general for a broad reading.",
        behavior: "BLOCKING",
        parameters: { type: "OBJECT", properties: { event: { type: "STRING", enum: ["marriage","love","love_marriage","marital_disputes","employment","promotion","business","salary","recognition","competition","job_change","transfer","wealth","financial_gains","financial_losses","education","higher_education","childbirth","foreign_travel","foreign_employment","return_home","property","property_loan","property_sale","residence_change","rental","property_disputes","litigation","legal_success","retirement","business_losses","debt","foreign_settlement","foreign_education","general"] }, date: {type:"STRING", description:"YYYY-MM-DD"} }, required:["event","date"] }
      },
      {
        name: "get_jyotish_sources",
        description: "Look up the curated traditional Jyotish rule references by topic; use when the caller asks for texts, sources or a concept.",
        behavior:"BLOCKING",
        parameters:{type:"OBJECT",properties:{topic:{type:"STRING",description:"The Jyotish topic or rule being discussed"}},required:["topic"]}
      },
      {
        name: "get_transits",
        description: "REQUIRED for any transit claim about one date. Returns fresh Swiss-Ephemeris sidereal positions and houses from this person's natal Lagna, Moon and Sun. Never state a transit sign or effect before calling it in the current turn.",
        behavior: "BLOCKING",
        parameters: {
          type: "OBJECT",
          properties: {
            date: { type: "STRING", description: "YYYY-MM-DD" },
            time: { type: "STRING", description: "HH:MM, 24-hour local time. Default 12:00." }
          },
          required: ["date"]
        }
      },
      {
        name: "get_transit_timeline",
        description: "REQUIRED for upcoming transits, forecasts, timing or any date range. Returns fresh Swiss-Ephemeris start/end positions, ingresses, stations, natal contacts, natal houses and Dasha context. Never answer a period transit question without it.",
        behavior: "BLOCKING",
        parameters: {
          type: "OBJECT",
          properties: {
            event: { type: "STRING", description: "Same event key as analyze_event; general for a broad forecast. Enables event-specific timeline evidence." },
            startDate: { type: "STRING", description: "YYYY-MM-DD" },
            endDate: { type: "STRING", description: "YYYY-MM-DD" },
            planets: { type: "ARRAY", items: { type: "STRING" }, description: "Planets to track, e.g. [\"Saturn\",\"Jupiter\"]. Default: the slow planets." }
          },
          required: ["startDate", "endDate"]
        }
      },
      {
        name: "get_dasha",
        description: "Vimshottari dasha (Mahadasha, Antardasha, Pratyantardasha with exact dates) running on any date, plus all Antardashas of that Mahadasha. Use for every dasha question about a date other than today.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING", description: "YYYY-MM-DD; default today" } }, required: [] }
      },
      {
        name: "show_astrologers",
        description: "Required before answering an explicit request for a human astrologer recommendation. Returns named Jeevan Niti human astrologers, their listed expertise and booking links. No birth data needed. Speak the returned names.",
        behavior: "BLOCKING",
        parameters: { type: "OBJECT", properties: { topic: { type: "STRING", description: "The area, e.g. marriage, career, money" } }, required: ["topic"] }
      },
      {
        name: "connect_astrologer",
        description: "Opens the booking page of one Jeevan Niti human astrologer so the caller can book a slot. Call it whenever the caller asks to be connected to, book, or see the page of an astrologer.",
        behavior: "BLOCKING",
        parameters: { type: "OBJECT", properties: { name: { type: "STRING", description: "The astrologer's name as said, or the one you recommended; empty if they only said 'connect me'" } }, required: [] }
      },
      {
        name: "set_reply_language",
        description: "Set the language to reply in, as the user requested. Use 'auto' to match whatever language they speak.",
        behavior: "BLOCKING",
        parameters: { type: "OBJECT", properties: { language: { type: "STRING", description: "Language name in English, e.g. Hindi, English, Tamil, or auto" } }, required: ["language"] }
      }
    ]
  }];

  /* ---------------- Audio helpers (ported from VOX) ---------------- */
  // Anti-aliased resampler to 16 kHz: plain interpolation folds hiss into the speech band and hurts recognition.
  function makeResampler(inputRate) {
    var length = inputRate > IN_RATE ? 47 : 1, taps = new Float32Array(length), mid = (length - 1) / 2, cutoff = Math.min(0.45 * IN_RATE, 7400) / inputRate, sum = 0, i;
    for (i = 0; i < length; i++) {
      var x = i - mid, sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
      var w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / Math.max(1, length - 1)) + 0.08 * Math.cos(4 * Math.PI * i / Math.max(1, length - 1));
      taps[i] = length === 1 ? 1 : sinc * w; sum += taps[i];
    }
    for (i = 0; i < length; i++) taps[i] /= sum;
    var history = new Float32Array(length - 1), position = 0, previous = 0, step = inputRate / IN_RATE;
    return function (input) {
      var pad = length - 1, buf = new Float32Array(pad + input.length), n, k;
      buf.set(history); buf.set(input, pad); history = buf.slice(buf.length - pad);
      var filtered = new Float32Array(input.length);
      for (n = 0; n < input.length; n++) { var acc = 0; for (k = 0; k < length; k++) acc += taps[k] * buf[n + pad - k]; filtered[n] = acc; }
      var out = [], pos = position;
      while (pos < filtered.length - 1) { var l = Math.floor(pos), f = pos - l; var left = l < 0 ? previous : filtered[l]; out.push(left + (filtered[l + 1] - left) * f); pos += step; }
      position = pos - filtered.length; previous = filtered[filtered.length - 1] || 0;
      var pcm = new Int16Array(out.length);
      for (n = 0; n < out.length; n++) { var s = Math.max(-1, Math.min(1, out[n])); pcm[n] = s < 0 ? s * 0x8000 : s * 0x7fff; }
      return pcm;
    };
  }

  // Adaptive noise gate: softens steady background noise between words (never cuts speech), removes rumble,
  // and raises its threshold while Drishti is speaking so speaker echo isn't heard as the caller.
  function makeGate() {
    var floor = 0.004, gain = 1, hold = 0, prevIn = 0, prevOut = 0, g = { speech: false };
    g.process = function (samples, rate, playing) {
      var out = new Float32Array(samples.length), alpha = 1 / (1 + 2 * Math.PI * 90 / rate), sum = 0, i;
      for (i = 0; i < samples.length; i++) { var v = alpha * (prevOut + samples[i] - prevIn); prevIn = samples[i]; prevOut = v; out[i] = v; sum += v * v; }
      var rms = Math.sqrt(sum / Math.max(1, samples.length));
      floor = rms < floor ? floor * 0.7 + rms * 0.3 : (!playing && rms < floor * 2.2 ? floor * 1.005 : floor);
      floor = Math.min(Math.max(floor, 0.0008), 0.05);
      var threshold = playing ? Math.max(floor * 5, 0.025) : Math.max(floor * 2.2, 0.006);
      g.speech = rms > threshold; g.rms = rms; g.floor = floor;
      if (g.speech) hold = playing ? 3 : 9; else if (hold > 0) hold--;
      var target = hold > 0 ? 1 : (playing ? 0.55 : 0.85), start = gain;
      var ramp = target > start ? Math.min(out.length, Math.round(rate * 0.01)) : out.length;
      for (i = 0; i < out.length; i++) out[i] *= i < ramp ? start + (target - start) * (i / ramp) : target;
      gain = target;
      return out;
    };
    return g;
  }

  // Very quiet room tone under the voice so it feels like a real call; ducks while Drishti speaks.
  function makeAmbience(ctx) {
    var len = Math.floor(ctx.sampleRate * 9), buffer = ctx.createBuffer(2, len, ctx.sampleRate), fade = Math.floor(ctx.sampleRate * 0.25);
    for (var ch = 0; ch < 2; ch++) {
      var d = buffer.getChannelData(ch), b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, sq = 0, i;
      for (i = 0; i < len; i++) {
        var w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; sq += d[i] * d[i];
      }
      var r = Math.sqrt(sq / len) || 1;
      for (i = 0; i < len; i++) d[i] /= r;
      for (i = 0; i < fade; i++) { var t = i / fade; d[i] = d[i] * t + d[len - fade + i] * (1 - t); }
    }
    var src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; src.loopEnd = buffer.duration - 0.25;
    var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 110;
    var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1600;
    var gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(gain); gain.connect(ctx.destination); src.start();
    var enabled = true, speaking = false;
    function apply() { gain.gain.setTargetAtTime(enabled ? (speaking ? 0.0038 : 0.006) : 0, ctx.currentTime, speaking ? 0.08 : 0.6); }
    apply();
    return {
      speaking: function (v) { if (v !== speaking) { speaking = v; apply(); } },
      enabled: function (v) { enabled = v; apply(); },
      stop: function () { try { src.stop(); } catch (e) {} try { gain.disconnect(); } catch (e) {} }
    };
  }

  function $(sel) { return document.querySelector(sel); }
  function b64(samples) {
    var bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), bin = "";
    for (var o = 0; o < bytes.length; o += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(o, Math.min(o + 0x8000, bytes.length)));
    return btoa(bin);
  }
  function pcmOut(base64) {
    var bin = atob(base64), view = new DataView(new ArrayBuffer(bin.length));
    for (var i = 0; i < bin.length; i++) view.setUint8(i, bin.charCodeAt(i));
    var out = new Float32Array(Math.floor(bin.length / 2));
    for (var j = 0; j < out.length; j++) out[j] = view.getInt16(j * 2, true) / 0x8000;
    return out;
  }
  function joinText(prev, delta) {
    if (!prev) return delta;
    if (/\s$/.test(prev) || /^\s/.test(delta)) return prev + delta;
    if (/[.!?,;:।]$/.test(prev) && /^[\p{L}\p{N}]/u.test(delta)) return prev + " " + delta;
    return prev + delta;
  }
  function describeNow() {
    var d = new Date(), h = d.getHours(), part = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
    var when = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(d);
    var iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString();
    return when + " (" + part + "); today's date is " + iso.slice(0, 10) + ", local time " + iso.slice(11, 16);
  }

  var TEXT_ON = /\b(text only|reply in text|stop speaking|sirf text|text me (?:likho|batao))\b/i;
  var VOICE_ON = /\b(speak again|voice mode|back to voice|bol ke batao|awaaz me)\b/i;
  var STOP = [/\b(?:stop|wait|hold on|hang on|enough|shut up|be quiet|pause|one sec(?:ond)?|that's enough)\b/, /\b(?:ruko|ruk jao|rukiye|ruk ja|bas|bas karo|chup|chup karo|thamo|ek minute)\b/, /(?:रुको|रुक जाओ|बस|चुप|ठहरो|एक मिनट)/];
  function isStop(text) {
    var t = String(text || "").normalize("NFKC").toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{M}\s']/gu, " ").trim();
    if (!t || t.split(/\s+/).length > 5 || /\b(?:don't|do not|never)\s+stop\b/.test(t)) return false;
    return STOP.some(function (p) { return p.test(t); });
  }
  var NUDGE_DELAYS = [30000, 60000, 90000];
  var NUDGES = [
    "(The caller hasn't answered for a few seconds. Follow up naturally in one short line: gently re-ask or rephrase your last question, or offer one relevant thought from their chart. Don't mention the silence.)",
    "(Still no answer. Check in briefly and warmly, by name if you know it. One short line.)",
    "(Still quiet. Say in one short line that you're here whenever they want to continue.)"
  ];

  /* ---------------- UI ---------------- */
  function buildUi() {
    var el = document.createElement("section");
    el.id = "liveVoice"; el.className = "lv"; el.hidden = true; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Drishti live voice");
    el.innerHTML =
      '<div class="lv-top"><div class="lv-brand"><span class="lv-mark">D</span><div><strong>DRISHTI</strong><small>' + (cfg.mode === "western" ? "Western" : "Vedic") + ' · Live voice consultation</small></div></div>' +
      '<button type="button" class="lv-x" id="lvClose" aria-label="End voice call">✕</button></div>' +
      '<div class="lv-stage" id="lvStage"><div class="lv-ring lv-r1"></div><div class="lv-ring lv-r2"></div><div class="lv-orb" id="lvOrb"><svg class="lv-emblem" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="100" fill="#3b2160"/><circle cx="100" cy="100" r="84" fill="#4c2c7a"/><g class="lv-petals" fill="#e8892b"><path transform="rotate(0 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/><path transform="rotate(45 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/><path transform="rotate(90 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/><path transform="rotate(135 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/><path transform="rotate(180 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/><path transform="rotate(225 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/><path transform="rotate(270 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/><path transform="rotate(315 100 100)" d="M100 26c13 16 17 30 0 46c-17-16-13-30 0-46z"/></g><path d="M44 100c16-24 36-36 56-36s40 12 56 36c-16 24-36 36-56 36s-40-12-56-36z" fill="#f6ead8"/><circle class="lv-iris" cx="100" cy="100" r="21" fill="#e8892b"/><circle cx="100" cy="100" r="10" fill="#3b2160"/><circle cx="106" cy="94" r="3.6" fill="#f6ead8"/></svg></div></div>' +
      '<div class="lv-video" id="lvVideo" hidden><div class="lv-frame" id="lvFace"></div><span class="vc-hud" aria-hidden="true"><span class="vc-live"></span><span class="vc-time" id="lvCallTime">00:00</span><span class="vc-sig"><i></i><i></i><i></i><i></i></span><span class="vc-hd">HD</span></span><span class="lv-ai">AI</span><span class="lv-name" id="lvName"></span><span class="vc-self" id="lvSelf" aria-hidden="true"><span><b><svg viewBox="0 0 24 24" width="60%" height="60%"><circle cx="12" cy="8.5" r="4.2" fill="currentColor"/><path d="M3.8 21c.9-4.3 4.2-6.6 8.2-6.6s7.3 2.3 8.2 6.6z" fill="currentColor"/></svg></b>You</span></span></div>' +
      '<h2 class="lv-state" id="lvState">Connecting…</h2>' +
      '<p class="lv-sub" id="lvSub"></p>' +
      '<p class="lv-err" id="lvErr" hidden></p>' +
      '<div class="lv-picks" id="lvPicks" hidden></div>' +
      '<div class="lv-controls">' +
      '<button type="button" id="lvMute" aria-pressed="false"><span>🎙</span><small>Mute</small></button>' +
      '<button type="button" id="lvMode" aria-pressed="false"><span>🔊</span><small>Voice</small></button>' +
      '<button type="button" id="lvAmb" aria-pressed="true"><span>〰</span><small>Room</small></button>' +
      '<button type="button" id="lvStop"><span>⏹</span><small>Stop</small></button>' +
      '<button type="button" id="lvEnd" class="lv-end"><span>✆</span><small>End</small></button></div>' +
      '<p class="lv-hint">Bolte rahiye — beech me rokna ho to seedha bol dijiye. AI astrologer; sirf margdarshan, nischit bhavishyavani nahi.</p>';
    document.body.appendChild(el);
    ui = { root: el, picks: $("#lvPicks"), state: $("#lvState"), sub: $("#lvSub"), err: $("#lvErr"), mute: $("#lvMute"), mode: $("#lvMode"), amb: $("#lvAmb"),
      stage: $("#lvStage"), video: $("#lvVideo"), self: $("#lvSelf"), callTime: $("#lvCallTime"), face: $("#lvFace"), name: $("#lvName"), brandTitle: el.querySelector(".lv-brand strong"), brandSub: el.querySelector(".lv-brand small"), mark: el.querySelector(".lv-mark"), brandSubText: el.querySelector(".lv-brand small").textContent };
    $("#lvClose").addEventListener("click", end);
    $("#lvEnd").addEventListener("click", end);
    $("#lvStop").addEventListener("click", interrupt);
    ui.mute.addEventListener("click", toggleMute);
    ui.mode.addEventListener("click", function () { setTextOnly(!S.textOnly); });
    ui.amb.addEventListener("click", function () { setAmbience(read(AMBIENCE_KEY, "on") === "off"); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !ui.root.hidden) end(); });
  }

  function setState(name, label) {
    if (!ui || !S) return;
    if (S.stateName === name && !label) return;
    S.stateName = name; ui.root.dataset.state = name;
    if (S.video && name !== "speaking" && window.DrishtiFace && window.DrishtiFace.mood) {
      window.DrishtiFace.mood(name); S.faceMood = name;
    }
    var who = (S.persona && S.persona.name) || "Drishti";
    ui.state.textContent = label || { connecting: S.video ? "Calling " + who + "…" : "Connecting…", listening: "Listening…", thinking: who + " is thinking…", speaking: who + " is speaking", error: "Something went wrong" }[name] || name;
  }
  function showError(msg) { ui.err.hidden = !msg; ui.err.textContent = msg || ""; }
  function setSub(text) { ui.sub.textContent = text || ""; }

  // Transcription fragments are used in RAM only for live timing and directory intent.
  // No call transcript is added to chat history or persisted.
  function appendT() {}
  function finalT() {}

  /* ---------------- Playback and controls ---------------- */
  function activateAvatar(session) {
    if (!session || S !== session || !session.avatarReady || session.avatarOn || session.avatarFailed || session.sources.size) return;
    session.avatarOn = true;
    if (session.mute && session.ctx) session.mute.gain.setTargetAtTime(0, session.ctx.currentTime, 0.01);
  }
  function avatarFailed(session) {
    if (!session || session.avatarFailed) return;
    session.avatarFailed = true; session.avatarReady = false;
    if (session.avatarOn) { session.avatarOn = false; if (session.mute && session.ctx) session.mute.gain.setTargetAtTime(1, session.ctx.currentTime, 0.01); }
  }
  function startAvatar(session) {
    var host = ui.face && ui.face.querySelector(".avp");
    if (!session.video || !session.persona || !window.DrishtiAvatar || !host) return;
    window.DrishtiAvatar.start(session.persona.id, host, { timeoutMs: 6000, onFail: function () { avatarFailed(session); } }).then(function (ok) {
      if (S !== session || !session.active) { if (ok) window.DrishtiAvatar.close(); return; }
      if (!ok) { session.avatarFailed = true; return; }
      session.avatarReady = true; activateAvatar(session);
    });
  }
  function stopPlayback() {
    if (S.avatarOn && window.DrishtiAvatar) window.DrishtiAvatar.skip();
    S.sources.forEach(function (s) { s.onended = null; try { s.stop(); } catch (e) {} try { s.disconnect(); } catch (e) {} });
    if (S.vis) S.vis.q.length = 0; // stop the mouth with the voice
    if (S.lip) { S.lip.reset(); S.lipBuf = ""; S.lipKey = ""; }
    S.audioTimeline = []; S.audioOffset = 0; S.expressionCues = []; S.expressionText = "";
    S.lastExpression = null; S.faceMood = null;
    if (S.drainTimer) { clearTimeout(S.drainTimer); S.drainTimer = null; }
    if (S.playbackClock) S.playbackClock.endTurn();
    S.resetTimelineOnDrain = false; S.bargeIn = false; S.speechMs = 0; S.held = [];
    if (S.video && window.DrishtiFace) { window.DrishtiFace.viseme(0, 0, 0); if (window.DrishtiFace.visemeAhead) window.DrishtiFace.visemeAhead(null); }
    S.sources.clear(); S.nextAt = S.ctx ? S.ctx.currentTime : 0;
    if (S.duckTimer) { clearTimeout(S.duckTimer); S.duckTimer = null; }
    if (S.out && S.ctx) S.out.gain.setTargetAtTime(1, S.ctx.currentTime, 0.02);
    if (S.amb) S.amb.speaking(false);
  }
  // The caller started talking over the voice: fade out in ~60 ms, drop the rest of that answer, and listen.
  function yieldToCaller(ctx) {
    var session = S;
    if (S.out && ctx) { try { S.out.gain.cancelScheduledValues(ctx.currentTime); S.out.gain.setTargetAtTime(0, ctx.currentTime, 0.02); } catch (e) {} }
    clearTimeout(S.duckTimer);
    S.duckTimer = setTimeout(function () {
      if (S !== session) return;
      stopPlayback(); S.bargeIn = true;
      if (S.out && S.ctx) S.out.gain.setTargetAtTime(1, S.ctx.currentTime, 0.02);
    }, 70);
    S.ignore = true; S.generating = false; S.bargeIn = true;
    finalT("assistant"); setState("listening");
    // Gemini normally confirms with "interrupted" (which clears this); never stay deaf if it does not.
    clearTimeout(S.ignoreTimer);
    S.ignoreTimer = setTimeout(function () { if (S === session) S.ignore = false; }, 6000);
  }
  function interrupt() { S.ignore = true; cancelAnswer(S); S.directoryRepair = null; S.generating = false; stopPlayback(); finalT("assistant"); setState("listening"); }
  function setTextOnly(on) {
    S.textOnly = on; setSub(""); if (on) stopPlayback();
    ui.mode.setAttribute("aria-pressed", String(on));
    ui.mode.querySelector("small").textContent = on ? "Text only" : "Voice";
    ui.mode.querySelector("span").textContent = on ? "🔇" : "🔊";
    if (S.amb) S.amb.enabled(!on && read(AMBIENCE_KEY, "on") !== "off");
  }
  function setAmbience(on) {
    store(AMBIENCE_KEY, on ? "on" : "off");
    ui.amb.setAttribute("aria-pressed", String(on));
    if (S && S.amb) S.amb.enabled(on && !S.textOnly);
  }
  function toggleMute() {
    S.muted = !S.muted;
    if (S.mic) S.mic.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; });
    ui.mute.setAttribute("aria-pressed", String(S.muted));
    ui.mute.querySelector("small").textContent = S.muted ? "Unmute" : "Mute";
  }
  // Lip sync: derive vowel and consonant mouth shapes every 20 ms, scheduled at the exact time each piece plays.
  //  o = jaw opening (loudness), w = lip width (+1 wide "ee" … -1 rounded "oo"), f = teeth for "s"/"sh"/"f".
  function mouthFrames(x, at, rate, V) {
    rate = rate || OUT_RATE;
    V = V || (S.vis || (S.vis = { q: [], peak: -26 }));
    var N = Math.round(rate / 100); // 10 ms frames: consonant closures and fast syllables
    var windowed = new Float32Array(N);
    for (var wi = 0; wi < N; wi++) windowed[wi] = 0.54 - 0.46 * Math.cos(2 * Math.PI * wi / (N - 1));
    function band(start, freq) {
      var k = Math.round(N * freq / rate), omega = 2 * Math.PI * k / N, coeff = 2 * Math.cos(omega), s0 = 0, s1 = 0, s2 = 0;
      for (var n = 0; n < N; n++) { s0 = (x[start + n] || 0) * windowed[n] + coeff * s1 - s2; s2 = s1; s1 = s0; }
      return Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2);
    }
    for (var i = 0; i < x.length; i += N) {
      var e = 0, z = 0, prev = x[i];
      for (var j = i; j < Math.min(i + N, x.length); j++) { var a = x[j]; e += a * a; if ((a >= 0) !== (prev >= 0)) z++; prev = a; }
      var rms = Math.sqrt(e / Math.min(N, x.length - i)), db = 20 * Math.log10(rms + 1e-6);
      V.peak = Math.max(-34, db, V.peak - 0.04);
      var o = Math.max(0, Math.min(1, (db - (V.peak - 30)) / 24));
      o = o * o * (3 - 2 * o);                              // soft knee: quiet sounds barely open the mouth
      var low = band(i, 350) + band(i, 600) + 1e-9, mid = band(i, 900) + band(i, 1400), highMid = band(i, 2100) + band(i, 2800), high = band(i, 3800) + band(i, 5200), total = low + mid + highMid + high;
      var w; // oo≈-1, aa≈0, ee≈+0.8
      var f = o > 0.035 ? Math.max(0, Math.min(1, (Math.max(high / total, z / N * 1.8) - 0.22) / 0.34)) : 0;
      var spread = highMid / (low + mid + 1e-9), round = low / (mid + highMid + 1e-9);
      w = Math.max(-1, Math.min(1, spread * 1.5 - round * 0.48 - 0.08));
      o *= 0.72 + Math.min(0.38, mid / total * 0.7);
      if (db < -49 || o < 0.045) { o = 0; w = 0; f = 0; }
      else if (f > 0.35) { o = Math.min(o, 0.24); w = Math.max(w, 0.28); }
      else o *= w > 0 ? 1 - 0.32 * w : 1 - 0.2 * -w;
      V.q.push({ t: at + i / rate, end: at + Math.min(i + N, x.length) / rate, o: o, w: w, f: f });
    }
    if (V.q.length > 18000) V.q.splice(0, V.q.length - 18000);
    return V;
  }
  function mouthAt(t, V) {
    var q = (V || S.vis) && (V || S.vis).q; if (!q || !q.length) return null;
    while (q.length > 1 && q[1].t <= t) q.shift();         // drop frames already heard
    var a = q[0]; if (t < a.t || t >= a.end) return null;
    var b = q[1]; if (!b || b.t - a.end > 0.001) return a;
    var k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    return { o: a.o + (b.o - a.o) * k, w: a.w + (b.w - a.w) * k, f: a.f + (b.f - a.f) * k };
  }
  // Read-only look-ahead over the frames already scheduled for playback (does not consume the queue). Gives the face the
  // next ~260 ms of mouth shapes so lips can anticipate what is about to be said (coarticulation).
  function mouthAhead(t, gain) {
    var q = S.vis && S.vis.q; if (!q || !q.length) return null;
    var out = [], lastEnd = t;
    for (var i = 0; i < q.length && out.length < 14; i++) {
      var fr = q[i]; if (fr.end <= t) continue;
      var d = (fr.t - t) * 1000; if (d > 260) break;
      if (fr.t - lastEnd > 0.12) break;                      // a real gap in the audio: nothing is known beyond it
      lastEnd = fr.end;
      if (out.length && d - out[out.length - 1].d < 18) continue;
      out.push({ d: Math.max(0, d), o: fr.o * gain, w: fr.w, f: fr.f * gain });
    }
    return out.length ? out : null;
  }
  // Transcript-derived lip contact hints (B = lips close, F = lip to teeth, N = stay open) for the next ~260 ms.
  // Optional: with no aligner, no text or no confident match this returns null and the audio-only mouth is used.
  function lipHints(t) {
    var al = S.lip; if (!al || !S.vis || !S.vis.q.length) return null;
    var key = S.vis.q.length + ":" + (S.lipVer || 0);
    if (S.lipKey !== key) { S.lipKey = key; try { al.update(S.vis.q, t); } catch (e) { S.lip = null; return null; } }
    var ev = al.window(t, 0.03, 0.26); if (!ev.length) return null;
    return ev.map(function(e) { return { d: (e.t - t) * 1000, kind: e.kind, edge: e.edge, nasal: e.nasal }; });
  }
  function lipFeed(delta) {
    if (!window.DrishtiLipText) return;
    if (!S.lip) S.lip = window.DrishtiLipText.createAligner();
    if (S.lipTurnEnded) { S.lip.newTurn(); S.lipBuf = ""; S.lipTurnEnded = false; }
    S.lipBuf = joinText(S.lipBuf || "", delta); S.lipBuf = S.lip.pushFragment(S.lipBuf); S.lipVer = (S.lipVer || 0) + 1;
  }
  function lipFlush() { if (S.lip) { S.lip.flush(); S.lipBuf = ""; S.lipTurnEnded = true; S.lipVer = (S.lipVer || 0) + 1; } }
  function expressionFromText(text) {
    var s = String(text || "").toLowerCase();
    if (!s.trim()) return "neutral";
    if (/sorry|difficult|pain|worr|stress|loss|afraid|concern|careful|delay|challenge|duk|pareshan|chinta|दुख|परेशान|चिंता|कठिन|मुश्किल|देरी|नुकसान/.test(s)) return "concerned";
    if (/good news|support|opportun|growth|success|strong|favour|helpful|shubh|achch|badhiya|शुभ|अच्छ|बढ़िया|सफल|लाभ|अवसर|खुशी/.test(s)) return "bright";
    if (/important|warning|must|cannot|risk|serious|exact|verify|not support|ज़रूरी|महत्वपूर्ण|सावधान|जोखिम/.test(s)) return "serious";
    if (/\?|perhaps|maybe|wonder|tell me|kya|kaise|kab|क्या|कैसे|कब/.test(s)) return "curious";
    return "warm";
  }
  function durationSeconds(offset) {
    if (typeof offset === "number") return Number.isFinite(offset) && offset >= 0 ? offset : null;
    if (typeof offset === "string" && /^\d+(?:\.\d+)?s$/.test(offset)) return parseFloat(offset);
    return null;
  }
  function audioOffsetAt(t, spans) {
    for (var i = spans.length - 1; i >= 0; i--) {
      var span = spans[i];
      if (t >= span.start && t < span.start + span.duration) return span.offset + t - span.start;
    }
    return null;
  }
  function expressionAt(offset, cues) {
    if (offset === null) return "neutral";
    var mood = "neutral", latest = -Infinity;
    for (var i = 0; i < cues.length; i++) if (cues[i].at <= offset && cues[i].at >= latest) { latest = cues[i].at; mood = cues[i].mood; }
    return mood;
  }
  // Never add a full startup delay between chunks of an ongoing answer. Carry a bounded
  // estimate of arrival jitter across turns, but preserve every sample (including genuine pauses).
  function makePlaybackClock() {
    var last = null, duration = 0, jitter = 0, penalty = 0;
    return {
      start: function(now, next, len) {
        var continuing = last !== null;
        if (continuing) {
          var excess = Math.max(0, now - last - duration);
          jitter = Math.min(0.22, Math.max(excess, jitter * 0.92));
        }
        var lead = Math.min(0.36, 0.18 + jitter + penalty);
        var at = scheduleStart(now, next, continuing, lead);
        if (continuing && next < now) penalty = Math.min(0.12, penalty + 0.025);
        last = now; duration = len;
        return at;
      },
      endTurn: function() { last = null; duration = 0; jitter *= 0.88; penalty *= 0.85; }
    };
  }
  function scheduleStart(now, next, continuing, lead) {
    if (next >= now + 0.003) return next;
    return Math.max(next, now + (continuing ? 0.024 : (lead || 0.18)));
  }
  function heardClock(ctx) {
    var ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
    if (ts && ts.contextTime > 0 && Number.isFinite(ts.performanceTime)) {
      return Math.min(ctx.currentTime, ts.contextTime + Math.max(0, performance.now() - ts.performanceTime) / 1000);
    }
    return ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
  }
  function pcmRate(mime) {
    if (!mime) return OUT_RATE;
    if (!/^audio\/pcm(?:;|$)/i.test(mime)) return null;
    var match = /(?:^|;)\s*rate=(\d+)/i.exec(mime);
    var rate = match ? Number(match[1]) : OUT_RATE;
    return rate >= 16000 && rate <= 48000 ? rate : null;
  }
  // A timestamped cue is precise; otherwise anchor the fragment to the received audio
  // and never move an expression backwards into a section the caller already heard.
  function expressionCueOffset(explicit, received, heard) {
    return explicit !== null ? explicit : Math.max(0, received - 0.18, heard === null ? 0 : heard);
  }
  // A completed provider turn is not necessarily a completed answer. Recognise
  // standalone waiting/working phrases, not answers that merely begin with one.
  function placeholderOnly(text) {
    var t = String(text || "").normalize("NFKC").toLowerCase().replace(/[’]/g, "'").trim();
    if (!t) return true;
    var clauses = t.split(/[.!?।;]+|\n+/).map(function(x) {
      return x.replace(/^(?:(?:sure|okay|ok|absolutely|of course|yes|certainly|alright|well|ji|haan|हाँ|जी|ठीक है)[,\s:]+)+/iu,"").trim();
    }).filter(Boolean);
    if (!clauses.length) return true;
    return clauses.every(function(x) {
      if (/^(?:sure|okay|ok|absolutely|of course|yes|certainly|alright|well|ji|haan|हाँ|जी|ठीक है)$/iu.test(x)) return true;
      // Acknowledging saved birth data is not an answer to a reading request.
      if (/^(?:noted|understood|got it|thank you|thanks)(?:[,\s]+(?:i(?:'ll| will| have|'ve)|your|the)\b.*)?$/iu.test(x) && (/^(?:noted|understood|got it|thank you|thanks)$/i.test(x) || /\b(?:birth details|birth information|in mind|conversation context)\b/i.test(x)) && !/\b(?:because|indicates|occupies|aspects|rules)\b/i.test(x) && x.split(/\s+/).length <= 30) return true;
      if (/^i(?:'ll| will| have|'ve| am|'m)\s+(?:keep|remember|use|save|note|record|retain|take into account|bear in mind|noted|saved|recorded|remembered)\b.*\b(?:birth|details|context|conversation|information|mind)\b/iu.test(x) && x.split(/\s+/).length <= 35 && !/\b(?:because|indicates|occupies|aspects|rules)\b/i.test(x)) return true;
      if (/\d|\b(?:because|however|means|indicates|rules|occupies|aspect(?:s|ed)?|therefore|from\s+\w+\s+to)\b|(?:क्योंकि|इसलिए|दशा में|भाव में|राशि में)/iu.test(x)) return false;
      if (/^(?:(?:please\s+)?(?:just\s+)?(?:one|a|another)\s+(?:moment|second|minute)|(?:please\s+)?(?:hold on|hang on|wait)(?:\s+(?:a moment|a second|a minute|please|while i .*))?|(?:give me|bear with me for)\s+(?:a|one|just a)\s+(?:moment|second|minute))(?:\s+please)?$/iu.test(x)) return true;
      if (/^(?:(?:i(?:'m| am| will|'ll)|let me|allow me to)\s+(?:just\s+|quickly\s+|now\s+)*(?:get(?:ting)?|check(?:ing)?|look(?:ing)?|pull(?:ing)?|calculat(?:e|ing)|prepar(?:e|ing)|read(?:ing)?|review(?:ing)?|find(?:ing)?|verif(?:y|ying)|gather(?:ing)?|process(?:ing)?|work(?:ing)?|analy[sz](?:e|ing))\b|(?:your|the)\s+(?:chart|answer|reading|details)\s+is\s+being\s+(?:prepared|calculated|checked)\b)/iu.test(x)) return x.split(/\s+/).length <= 24 && !/[,:]\s*(?:your|the|this|jupiter|saturn|mercury|venus|mars|rahu|ketu|sun|moon)\b/i.test(x);
      if (/^(?:i(?:'ll| will)\s+(?:tell|share|explain|give)\s+(?:you|the|that|it)\b|(?:let me|i(?:'m| am))\s+just\s+one\s+moment)/iu.test(x)) return x.split(/\s+/).length <= 16;
      if (/^(?:main|mai|mein)\s+(?:abhi\s+|zara\s+|aapki?\s+|aapke\s+|yeh?\s+|isko\s+|chart\s+|kundli\s+)*(?:dekh|check|calculate|nikal|taiyaar|tayyar|bata|kar)\s*(?:rahi|raha|rhi|rha|leti|leta|deti|deta|dungi|dunga|hoon|hun|karungi|karunga|rahi hoon|raha hoon|kar rahi|kar raha|ke batati|ke batata|ke bataungi|ke bataunga)/iu.test(x)) return x.split(/\s+/).length <= 18;
      if (/^(?:ek|bas ek|sirf ek|thoda)\s+(?:minute|second|pal|samay|rukiye|rukie)|^(?:एक|बस एक|ज़रा|जरा|थोड़ा)\s*(?:मिनट|सेकंड|पल|समय|रुकिए|रुकिये)|^(?:मैं|मै)\s*(?:अभी|ज़रा|जरा|आपकी|आपका|आपके|यह|इसे|कुंडली|कुण्डली|चार्ट|देख|जाँच|गणना|तैयार|कर|बता|रही|रहा|लेती|लेता|हूँ|हूं|है|करती|करता|दूँगी|दूँगा|दूंगी|दूंगा|बताती|बताता|बताऊँगी|बताऊँगा|\s)+$/u.test(x)) return x.split(/\s+/).length <= 18;
      return false;
    });
  }
  function newAnswer() {
    return { question:"", text:"", postToolText:"", audio:false, audioAfterTool:false, lastProgress:Date.now(), endedAt:null, retried:false, pending:new Set(), results:[] };
  }
  function cancelToolTimer(session,id) {
    var entry = session.toolTimers && session.toolTimers.get(id);
    if (entry) { clearTimeout(entry.timer); entry.resolve({error:"Tool call cancelled."}); session.toolTimers.delete(id); }
  }
  function cancelAnswer(session) {
    if (session.answer) session.answer.pending.forEach(function(id) {
      session.cancelledTools.add(id); cancelToolTimer(session,id);
    });
    session.answer = null;
  }
  function receiveQuestion(session, text) {
    var a = session.answer;
    if (!a || a.endedAt !== null || a.retried) a = session.answer = newAnswer();
    a.question = joinText(a.question, text).slice(-1600);
    a.lastProgress = Date.now();
  }
  function compactToolResult(result) {
    // Keep the response a structured JSON value; never cut serialized JSON in
    // the middle of a field or return a fragment as a string.
    if (result == null) return {error:"No result was returned. Explain this to the caller."};
    var json = JSON.stringify(result);
    if (json.length <= 24000) return result;
    if (typeof result !== "object" || Array.isArray(result)) return {error:"Result too large to read reliably. Narrow the requested date range or question."};
    var slim = Object.assign({}, result);
    if (slim.predictionEvidence) {
      // The personal evidence already contains natal, Dasha, transit, sources;
      // redundant intermediate derivations need not be sent twice.
      delete slim.stellarEvidence; delete slim.levels; delete slim.combined;
      if (slim.dasha) {
        slim.dasha = Object.assign({},slim.dasha);
        delete slim.dasha.antardashasInThisMahadasha;
      }
    }
    // Preserve full timeline events and source evidence. The model can consume
    // a large structured result; slicing the JSON itself can corrupt dates,
    // required houses or the result's shape.
    return slim;
  }
  function hasActualAnswer(a) {
    var spoken = a.results.length ? a.postToolText : a.text;
    return spoken.trim() ? !placeholderOnly(spoken) : (a.results.length ? a.audioAfterTool : a.audio);
  }
  function explicitSpokenBirth(text) {
    var q=String(text||"");
    if (/\b(?:already saved|are saved|is saved|in context|on file|not known|unknown|not sure)\b/i.test(q)) return false;
    return /(?:\bi was born\b|\bmy (?:date of birth|birth date|dob|birth time|birthplace|birth place|birth details) (?:is|are|was|:)|\bmera janm\b|\bmeri (?:dob|date of birth|birth date|birth time)\b|मेरा जन्म|मेरी जन्म तिथि)/iu.test(q)&&!/^(?:what|when|where|do you|can you|tell me|repeat|read back)\b/i.test(q);
  }
  function followThrough(session) {
    var a = session.answer;
    if (S !== session || !a || !session.active || !session.ready || !sameConversation(session) || session.ignore || a.pending.size || session.sources.size || session.drainTimer || session.directoryRepair) return;
    if (isStop(a.question)) { session.answer = null; return; }
    if (!a.question.trim() && !a.results.length) return;
    var now = Date.now(), completed = a.endedAt !== null;
    if (completed ? now - Math.max(a.endedAt,a.lastProgress) < 700 : now - a.lastProgress < 9000) return;
    // No transcript can be a provider transcription omission. If audible
    // speech really arrived after the last tool, don't replay blindly.
    var missedBirth = !!(cfg.tools && cfg.tools.save_spoken_birth_details && explicitSpokenBirth(a.question) && !a.results.some(function(r){return r.name==="save_spoken_birth_details";}));
    var useful = hasActualAnswer(a) && !missedBirth;
    if (useful) {
      session.answer = null;
      session.generating = false; setState("listening");
      return;
    }
    if (a.retried) {
      session.answer = null; session.generating = false; setState("listening");
      showError("The voice service did not finish its answer. Please repeat your question; No completed reply was received.");
      return;
    }
    a.retried = true; a.endedAt = null; a.lastProgress = now; a.text = ""; a.postToolText = ""; a.audio = false; a.audioAfterTool = false;
    session.generating = true; setState("thinking"); showError("");
    // Use the original query and actual returned data, not a synthetic follow-up
    // question. This repairs both skipped functions and lost post-tool audio.
    var facts = missedBirth ? "\nThe caller just spoke new birth details. Call save_spoken_birth_details with action stage now, then read back the result and ask only missing details or verbal confirmation." : a.results.length ? "\nVerified tool results already returned (use them, do not repeat successful calls):\n" + JSON.stringify(a.results) : "\nIf a fresh calculation is required and no result has arrived, call the appropriate tool now, then speak its result.";
    say(session.ws, "(Finish the caller's unanswered question NOW in their language. Say the actual answer, not another waiting phrase, apology, or promise. If data is missing, ask the specific missing detail. If a tool failed, explain why. Original question: " + JSON.stringify(a.question || "the most recent spoken question in this call") + facts + ")");
  }
  function maybeSpeakDirectoryRepair(session) {
    var repair = session.directoryRepair;
    if (!repair || !repair.ready || session.generating || session.sources.size || S !== session || !session.active || !session.ready) return;
    session.directoryRepair = null;
    if (session.inputSequence !== repair.sequence || !repair.names.length || Date.now() - repair.created > 12000 || session.textOnly || session.ignore) return;
    if (session.answer) {
      if (session.answer.retried) return;
      session.answer.retried = true; session.answer.endedAt = null; session.answer.lastProgress = Date.now(); session.answer.text = ""; session.answer.postToolText = ""; session.answer.audio = false;
    }
    session.generating = true; setState("thinking");
    say(session.ws, "(You have not yet named the human astrologers the caller requested. Briefly recommend both of these actual directory names and say their boxes are on the right of the screen to tap, or they can say a name to be taken to the booking page: " + repair.names.join(", ") + ". Use the caller's language. Do not ask for birth details.)");
  }
  // Phones play the voice through a loudspeaker right next to the mic.
  function onPhone() { try { return !!((navigator.userAgentData && navigator.userAgentData.mobile) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "")); } catch (e) { return false; } }
  function playbackDrained() {
    if (!S.sources.size) {
      activateAvatar(S);
      S.drainTimer = null;
      if (S.amb) S.amb.speaking(false);
      // A temporary audio gap is not the end of the assistant's turn.
      if (S.ready && !S.generating) {
        S.lastActivity = Date.now(); setState(S.answer && !isStop(S.answer.question) && !hasActualAnswer(S.answer) && (S.answer.question || S.answer.results.length) ? "thinking" : "listening");
        if (S.resetTimelineOnDrain) { S.audioTimeline = []; S.audioOffset = 0; S.expressionCues = []; S.expressionText = ""; S.resetTimelineOnDrain = false; }
        maybeSpeakDirectoryRepair(S);
        followThrough(S);
      }
    }
  }
  function play(data, mime) {
    if (S.ignore || S.textOnly || !S.ctx) return false;
    var rate = pcmRate(mime); if (!rate) return false;
    var samples; try { samples = pcmOut(data); } catch (e) { return false; }
    if (!samples.length) return false;
    clearTimeout(S.drainTimer); S.drainTimer = null;
    var session = S, ctx = S.ctx;
    if (S.avatarOn && window.DrishtiAvatar) window.DrishtiAvatar.send(samples, rate);
    var buf = ctx.createBuffer(1, samples.length, rate); buf.getChannelData(0).set(samples);
    var src = ctx.createBufferSource(); src.buffer = buf; src.connect(S.analyser);
    src.onended = function () {
      session.sources.delete(src); try { src.disconnect(); } catch (e) {}
      if (S === session && S.ctx === ctx && !S.sources.size) {
        // onended is render-clock time; hardware may still be playing the final syllable.
        var remaining = Math.max(0, S.nextAt - heardClock(ctx));
        if (remaining > 0.005 && (ctx.outputLatency || ctx.baseLatency || ctx.getOutputTimestamp)) {
          S.drainTimer = setTimeout(function() {
            if (S === session && S.ctx === ctx && !S.sources.size) playbackDrained();
          }, Math.min(400, remaining * 1000 + 12));
        } else playbackDrained();
      }
    };
    var at = S.playbackClock.start(ctx.currentTime, S.nextAt, buf.duration);
    try { src.start(at); } catch (e) { try { src.disconnect(); } catch (_) {} return false; }
    if (S.video) mouthFrames(samples, at, rate);
    S.audioTimeline.push({start: at, duration: buf.duration, offset: S.audioOffset});
    S.audioOffset += buf.duration;
    // Both call modes use a single audible clock, including microphone overlap detection.
    while (S.audioTimeline.length > 1 && S.audioTimeline[0].start + S.audioTimeline[0].duration < heardClock(ctx) - 1) S.audioTimeline.shift();
    S.nextAt = at + buf.duration; S.sources.add(src);
    if (S.amb) S.amb.speaking(true);
    S.lastActivity = Date.now();
    return true;
  }
  function send(ws, obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
  // If the model has not recommended a human astrologer by itself, prompt it once, after the caller has had a real conversation.
  function maybeRecommendAstrologer(session) {
    if (!session || !session.active || session.astroShown || session.astroNudged || session.textOnly) return;
    var elapsed = Date.now() - (session.callStart || Date.now()), turns = session.callerTurns || 0;
    if (!((turns >= 3 && elapsed >= 60000) || (turns >= 2 && elapsed >= 150000))) return;
    session.astroNudged = true;
    var seq = session.inputSequence;
    setTimeout(function () {
      if (S !== session || !session.active || session.astroShown || session.generating || session.sources.size || session.inputSequence !== seq) { if (S === session && !session.astroShown) session.astroNudged = false; return; }
      session.generating = true; setState("thinking");
      say(session.ws, "(Do this now, briefly, in a warm natural way: you have been talking a while, so recommend a Jeevan Niti human astrologer for the caller's main concern. Call show_astrologers with that concern, say both names with one line each on why they fit, and that their boxes are on the right of the screen to tap, or they can say a name and you will open the booking page. Do not repeat your earlier reading. Use the caller's language.)");
    }, 1800);
  }
  function say(ws, note) { send(ws, { clientContent: { turns: [{ role: "user", parts: [{ text: note }] }], turnComplete: true } }); }

  function requestDirectory(topic) {
    return fetch((cfg.apiBase || "") + "/api/jeevaniti/recommend?topic=" + encodeURIComponent(String(topic || "general").slice(0, 200)), { signal: AbortSignal.timeout(2200) })
      .then(function(r) { if (!r.ok) throw new Error("Directory unavailable"); return r.json(); })
      .then(function(r) { if (!r.ok || !Array.isArray(r.astrologers)) throw new Error("Directory unavailable"); return r; });
  }
  function directoryResult(topic, session) {
    var key = String(topic || "general").trim().toLowerCase().slice(0, 200);
    if (!session.directory) session.directory = new Map();
    if (!session.directory.has(key)) session.directory.set(key, requestDirectory(key).catch(function() { return session.directorySeed || {astrologers: [], source: "unavailable"}; }));
    return session.directory.get(key);
  }
  function explicitDirectory(text, session) {
    if (!window.DrishtiAstrologerIntent || !window.DrishtiAstrologerIntent.isRecommendation(text)) return;
    // Even if the model fails to invoke its tool, the user gets a real directory result on screen.
    if (session.directoryRequested) return;
    session.directoryRequested = true;
    var generation = session.directoryGeneration = (session.directoryGeneration || 0) + 1;
    directoryResult(window.DrishtiAstrologerIntent.topicFrom(text) || session.lastTopic || "general", session).then(function(r) {
      if (S === session && session.active && generation === session.directoryGeneration) showPicks(r.astrologers, r.source);
    });
  }
  /* ---------------- Tools ---------------- */
  function sameConversation(call) {
    return !cfg.getConversationId || !call || call.conversationId === cfg.getConversationId();
  }
  async function runTool(name, args, callId) {
    var owner = S;
    if (!sameConversation(owner)) return {error:"Active consultation changed. End this call and start another for the correct native."};
    args = args && typeof args === "object" ? args : {};
    if (name === "set_reply_language") {
      var lang = String(args.language || "").replace(/[^\p{L}\s()-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 30);
      if (!lang || /^(auto|automatic|default|normal|match)/i.test(lang)) lang = "auto";
      store(LANG_KEY, lang === "auto" ? null : lang);
      return { ok: true, language: lang };
    }
    if (name === "show_astrologers") {
      try {
        var session = S; session.directoryRequested = true; session.directoryToolUsed = true; session.astroShown = true;
        var generation = session.directoryGeneration = (session.directoryGeneration || 0) + 1;
        var rr = await directoryResult(args.topic, session);
        if (S === session && session.active && generation === session.directoryGeneration) showPicks(rr.astrologers, rr.source);
        return { astrologers: (rr.astrologers || []).map(function (a) { return { name: a.name, specialities: a.specialities, years: a.years }; }), source: rr.source, note: rr.astrologers.length ? "Say both returned names aloud now, one line each. Two boxes with their names are on the right of the caller's screen; they can tap one or say the name to be taken to that astrologer's booking page." : "No names available; browse the Jeevan Niti astrologer directory on screen." };
      } catch (e) { return { error: "List unavailable; say they can see all astrologers on jeevaniti.com." }; }
    }
    if (name === "connect_astrologer") {
      var who = await resolveAstrologer(args.name, S);
      if (S !== owner) return { error: "Call ended." };
      openBooking(owner, who);
      return who ? { ok: true, opening: who.name, note: "Their booking page is opening now. Say in one short line that you are taking them to " + who.name + "'s page to book a slot." }
                 : { ok: true, opening: "astrologer directory", note: "That name is not listed; the full astrologer directory is opening. Say so in one short line." };
    }
    var tool = cfg.tools && cfg.tools[name];
    if (!tool) return { error: "Unknown tool " + name };
    setSub(name === "save_spoken_birth_details" ? "Checking your birth details…" : name === "get_birth_context" ? "Reading your birth details…" : name === "get_natal_chart" ? "Reading your Kundli…" : name === "get_transit_timeline" ? "Reading the transit timeline…" : "Calculating transits…");
    try {
      var result = await tool(args, {callId:owner.id, turn:owner.birthTurn||0, sequence:owner.inputSequence||0, isCurrent:function(){return S===owner&&owner.active&&sameConversation(owner)&&(!owner.cancelledTools||!owner.cancelledTools.has(callId));}});
      if (S !== owner || !sameConversation(owner)) return {error:"Active consultation changed. Start a new call."};
      if (result && result.astrologyMode && result.astrologyMode !== cfg.mode) return { error: "Astrology mode mismatch; do not use this result.", expectedMode: cfg.mode, receivedMode: result.astrologyMode };
      return result;
    }
    catch (e) { return { error: (e && e.message) || "Calculation failed." }; }
    finally { if (S === owner && owner.active) setSub(""); }
  }

  // Booking links for the suggested astrologers (a voice call can't carry a link).
  var SAFE_SITE = /^(www\.)?jeevaniti\.com$/;
  function siteUrl(u) { try { var url = new URL(u); if (url.protocol === "https:" && SAFE_SITE.test(url.hostname)) return url.href; } catch (e) {} return ""; }
  var CONNECT_RE = /\b(?:connect\w*|book(?:ing)?|schedule|redirect|take me to|open (?:his|her|their|the) (?:page|profile)|baat karwa\w*|milwa\w*|jod do)\b|कनेक्ट|बुक|मिलवा|बात करवा/i;
  function nameScore(spoken, name) {
    var norm = function (t) { return String(t || "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\b(?:acharya|pandit|pt|dr|ji|shri|sri|astrologer)\b/g, " ").split(/\s+/).filter(function (w) { return w.length > 1; }); };
    var want = norm(spoken), have = norm(name); if (!want.length || !have.length) return 0;
    return have.filter(function (w) { return want.indexOf(w) >= 0; }).length / have.length;
  }
  // Which astrologer the caller means: one named in the request, else the first one recommended on this call.
  async function resolveAstrologer(spoken, session) {
    var picks = (session && session.lastPicks) || [], best = null, top = 0;
    picks.forEach(function (a) { var sc = nameScore(spoken, a.name); if (sc > top) { top = sc; best = a; } });
    if (best && top >= 0.5) return best;
    var named = String(spoken || "").replace(/\b(?:that|this|the|first|one|him|her|them|whoever|you|suggested|recommended|astrologer|please|connect|me|with|to)\b/gi, " ").trim();
    if (named.length > 2) {
      try {
        var r = await fetch((cfg.apiBase || "") + "/api/jeevaniti/astrologer?name=" + encodeURIComponent(named.slice(0, 120)), { signal: AbortSignal.timeout(2500) }).then(function (x) { return x.json(); });
        if (r && r.astrologer && siteUrl(r.astrologer.url)) return r.astrologer;
      } catch (e) {}
    }
    if (picks.length) return picks[0];
    try { var d = await directoryResult(session && session.lastTopic || "general", session); if (d.astrologers && d.astrologers[0] && siteUrl(d.astrologers[0].url)) return d.astrologers[0]; } catch (e) {}
    return null;
  }
  // Take the caller to the booking page. A new tab keeps the call; if the browser blocks it (phones), go there in this tab after the astrologer's goodbye line.
  function openBooking(session, who) {
    if (!session || session.bookingOpened) return;
    session.bookingOpened = true;
    var url = (who && siteUrl(who.url)) || "https://jeevaniti.com/pages/astrologers";
    var chosen = null; try { chosen = Array.prototype.find.call(ui.picks.querySelectorAll("a.lv-pick"), function (x) { return x.href === url; }) || null; } catch (e) {}
    if (chosen) { chosen.classList.add("is-opening"); var cta = chosen.querySelector(".lv-cta"); if (cta) cta.textContent = "Opening booking page…"; ui.picks.hidden = false; }
    else if (ui && ui.picks) {
      ui.picks.innerHTML = '<a class="lv-pick is-opening" href="' + url.replace(/"/g, "&quot;") + '"><span class="lv-av" aria-hidden="true">✦</span><b>' + String(who ? who.name : "Jeevan Niti astrologers").replace(/[&<>"]/g, "") + '</b><span class="lv-badge">✓ Verified by Jeevaniti</span><span class="lv-cta">Opening booking page…</span></a>';
      ui.picks.hidden = false;
    }
    var w = null;
    try { w = window.open(url, "_blank"); if (w) w.opener = null; } catch (e) { w = null; }
    if (w) return;
    setTimeout(function () { if (S === session) end(); window.location.assign(url); }, 3200);
  }
  function showPicks(list, source) {
    if (!ui || !ui.picks) return;
    list = Array.isArray(list) ? list.filter(function(a) { return a && a.name && a.url; }) : [];
    if (S && list.length) S.lastPicks = list.slice();
    var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var safe = function (u) { try { var url = new URL(u); if (url.protocol === "https:" && /^(www\.)?jeevaniti\.com$/.test(url.hostname)) return esc(url.href); } catch(e) {} return "https://jeevaniti.com/pages/astrologers"; };
    var two = list.slice(0, 2);
    var ini = function (n) { var w = String(n).split(/\s+/).filter(function (x) { return x && !/^(acharya|dr\.?|pt\.?|pandit|shri|sri|mr\.?|ms\.?)$/i.test(x); }); return ((w[0] || n || "?").charAt(0) + (w[1] ? w[1].charAt(0) : "")).toUpperCase(); };
    ui.picks.innerHTML = "<p>Jeevan Niti astrologers · tap or say a name</p>" + two.map(function (a) { return '<a class="lv-pick" href="' + safe(a.url) + '" target="_blank" rel="noopener noreferrer" aria-label="Book a slot with ' + esc(a.name) + '"><span class="lv-av" aria-hidden="true">' + esc(ini(a.name)) + "</span><b>" + esc(a.name) + '</b><span class="lv-badge">✓ Verified by Jeevaniti</span><em>' + esc((a.specialities || []).slice(0, 2).join(" · ") || "Astrologer") + '</em><span class="lv-cta">Book Your Slot</span></a>'; }).join("");
    ui.picks.hidden = false;
  }

  /* ---------------- Session ---------------- */
  function setupMessage(token) {
    var requested = read(LANG_KEY, ""), appLang = (cfg.getLanguage && cfg.getLanguage()) || "";
    var ctx = (cfg.getContext && cfg.getContext()) || "";
    var birth = cfg.getBirthContext ? cfg.getBirthContext() : null;
    var chat = (cfg.getChatHistory && cfg.getChatHistory()) || "";
    var name = (cfg.getUserName && cfg.getUserName()) || "";
    var who = S.persona;
    var text = persona(who) +
      (who ? "\nYOUR NAME on this call is " + who.name + ", one of Jeevan Niti's AI astrologers. That is your one and only name: introduce yourself as " + who.name + ", never say Drishti, Drishti AI or another astrologer's name for yourself, and wherever these instructions say Drishti, it means you.\nYour personality: " + who.persona + "." : "") +
      "\n\nSYSTEM: " + (cfg.mode === "western" ? "Western (tropical) astrology: Sun, Moon, Rising, Placidus houses, aspects, outer planets." : "Vedic (sidereal, Lahiri) astrology: Lagna, rashi, nakshatra, whole-sign houses, Vimshottari dasha, gochar (transits).") +
      "\nCALLER'S LOCAL TIME: " + describeNow() + "." +
      (name ? "\nCALLER: " + name + ". Use their name naturally, not in every reply." : "\nCALLER: name unknown; ask it naturally early in the call.") +
      (requested ? "\nREPLY LANGUAGE: " + requested + ", as the caller requested. Keep to it until they ask otherwise." : appLang ? "\nLanguage selected in the app: " + appLang + ". Still follow the language they actually speak." : "") +
      (function () { var sky = (cfg.getSky && cfg.getSky()) || ""; return sky ? "\n\nCURRENT SKY (Swiss Ephemeris, calculated for today; your memory of planet positions is out of date, so for today use only these signs, exactly as given, and the transit tools for any other date):\n" + sky : ""; })() +
      (ctx ? "\n\nTHE CALLER'S DATA (your only source; do not invent beyond it):\n" + ctx : "\n\nNo chart is available yet. If they want a personal reading, request only missing birth fields and collect birth details verbally using save_spoken_birth_details if available.") +
      (birth ? "\n\nCURRENT BIRTH CONTEXT (structured; authoritative for the active consultation):\n" + JSON.stringify(birth) : "") +
      (chat ? "\n\nEARLIER WRITTEN CHAT (background only; never read it out):\n" + chat : "") +
      (S.directorySeed && S.directorySeed.astrologers.length ? "\n\nDIRECTORY FALLBACK (server-supplied entries, not guaranteed available; use only if show_astrologers is unavailable): " + S.directorySeed.astrologers.map(function(a) { return a.name + " (" + (a.specialities || []).join(", ") + ")"; }).join("; ") : "");
    var setup = {
      model: token.model,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: (S.persona && S.persona.voice) || VOICE } } } },
      systemInstruction: { parts: [{ text: text }] },
      tools: [{ functionDeclarations: TOOLS[0].functionDeclarations.filter(function (f) { return f.name === "set_reply_language" || f.name === "show_astrologers" || f.name === "connect_astrologer" || (cfg.tools && cfg.tools[f.name]); }) }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: "START_SENSITIVITY_HIGH", endOfSpeechSensitivity: "END_SENSITIVITY_LOW", prefixPaddingMs: 360, silenceDurationMs: 650 }, activityHandling: "START_OF_ACTIVITY_INTERRUPTS" },
    };
    // Gemini 4 Live does not support enableAffectiveDialog (2.5-only).
    if (/gemini-2\.5/.test(token.model)) setup.enableAffectiveDialog = true;
    S.usedOptional = !S.safeSetup;
    if (S.safeSetup) { delete setup.enableAffectiveDialog; delete setup.realtimeInputConfig; }
    return setup;
  }

  function cleanup() {
    cancelAnimationFrame(S.raf);
    clearTimeout(S.timer); clearTimeout(S.retryTimer); clearTimeout(S.directoryTimer); clearInterval(S.idleTimer); S.answer = null; if (S.toolTimers) { S.toolTimers.forEach(function(_,id){ cancelToolTimer(S,id); }); S.toolTimers.clear(); }
    var ws = S.ws; S.ws = null; S.ready = false;
    if (ws && ws.readyState < 2) try { ws.close(); } catch (e) {}
    if (S.proc) { S.proc.onaudioprocess = null; try { S.proc.disconnect(); } catch (e) {} S.proc = null; }
    if (S.worklet) { S.worklet.port.onmessage = null; try { S.worklet.disconnect(); } catch (e) {} S.worklet = null; }
    if (S.src) { try { S.src.disconnect(); } catch (e) {} S.src = null; }
    if (S.sources) stopPlayback();
    if (S.amb) { S.amb.stop(); S.amb = null; }
    if (S.mic) { S.mic.getTracks().forEach(function (t) { t.stop(); }); S.mic = null; }
    if (S.ctx) { try { S.ctx.close(); } catch (e) {} S.ctx = null; }
  }

  function retryWithoutOptional() {
    if (!S.usedOptional || S.ready || S.safeSetup) return false;
    S.safeSetup = true;
    console.warn("[Drishti voice] optional setup fields rejected; reconnecting without them");
    var id = S.id; cleanup();
    try { S.ctx = new (window.AudioContext || window.webkitAudioContext)(); S.ctx.resume(); } catch (e) { S.ctx = null; }
    connect(id);
    return true;
  }

  async function connect(attempt) {
    var session = S;
    setState("connecting", S.restore ? "Reconnecting…" : "Connecting…"); showError("");
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("Microphone ke liye HTTPS aur supported browser chahiye.");
      var directoryPromise = directoryResult("general", session).then(function(r) { session.directorySeed = r; });
      var stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
      if (S !== session || S.id !== attempt || !session.active) { stream.getTracks().forEach(function(t) { t.stop(); }); return; }
      S.mic = stream;
      S.mic.getAudioTracks().forEach(function(t) { t.enabled = !S.muted; });
      // Gemini constrained tokens can ignore setup fields sent only over the
      // WebSocket. Bind the active consultation context and tool declarations
      // into the ephemeral token as well. No API key or arbitrary model choice
      // is sent to the client, and no call context is persisted by this code.
      await directoryPromise;
      try { if (cfg.refreshSky) await Promise.race([cfg.refreshSky(), new Promise(function (r) { setTimeout(r, 6000); })]); } catch (e) {}
      if (S !== session || S.id !== attempt || !session.active) return;
      if (!sameConversation(session)) { end(); return; }
      var verifiedSetup = setupMessage({model:"models/gemini-4-live"});
      var tokenSetup = {systemInstruction:verifiedSetup.systemInstruction,tools:verifiedSetup.tools,inputAudioTranscription:verifiedSetup.inputAudioTranscription,outputAudioTranscription:verifiedSetup.outputAudioTranscription,realtimeInputConfig:verifiedSetup.realtimeInputConfig};
      var tokenRes = await fetch((cfg.apiBase || "") + "/api/realtime/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice: (S.persona && S.persona.voice) || VOICE, setup:tokenSetup }), signal: AbortSignal.timeout(18000) });
      var tok = await tokenRes.json().catch(function () { return {}; });
      if (S !== session || S.id !== attempt || !session.active) return;
      if (!tokenRes.ok || !tok.token) {
        if (/affective|realtime.?input|activity|unknown name|invalid json|cannot find field/i.test(tok.error || "") && retryWithoutOptional()) return;
        throw new Error(tok.error || "Voice session start nahi ho paaya (" + tokenRes.status + ").");
      }
      var ctx = (S.ctx && S.ctx.state !== "closed") ? S.ctx : new (window.AudioContext || window.webkitAudioContext)();
      S.ctx = ctx; try { await ctx.resume(); } catch (e) {}
      if (S !== session || S.id !== attempt || !session.active) return;
      var useWorklet = false;
      if (ctx.audioWorklet && window.AudioWorkletNode) {
        try { await ctx.audioWorklet.addModule("live-mic-worklet.js?v=1"); useWorklet = true; } catch(e) { console.warn("[Drishti voice] worklet unavailable; using browser capture fallback"); }
      }
      await directoryPromise;
      if (S !== session || S.id !== attempt || !session.active) return;
      S.analyser = ctx.createAnalyser(); S.analyser.fftSize = 256; S.analyser.smoothingTimeConstant = 0.8;
      S.out = ctx.createGain(); S.analyser.connect(S.out); S.mute = ctx.createGain(); S.mute.gain.value = S.avatarOn ? 0 : 1; S.out.connect(S.mute); S.mute.connect(ctx.destination);
      S.amb = makeAmbience(ctx); S.amb.enabled(read(AMBIENCE_KEY, "on") !== "off" && !S.textOnly);
      S.nextAt = 0; S.playbackClock = makePlaybackClock(); S.lastActivity = Date.now(); S.nudges = 0; S.speechMs = 0; S.held = []; S.bargeIn = false; S.drainTimer = null; S.faceMood = null;
      // When the browser confirms hardware/WebRTC echo cancellation, do not silence the
      // caller during playback. Gemini's server VAD handles natural overlapping speech.
      var track = S.mic.getAudioTracks()[0];
      var hasAEC = !!(track && track.getSettings && track.getSettings().echoCancellation === true);
      // On a phone the loudspeaker sits next to the mic: echo of the astrologer's own "Namaste" can sound like the caller
      // interrupting, which cuts the voice off. Phones always get the echo gate; computers keep full duplex with AEC.
      var phoneSpeaker = onPhone();
      S.callStart = Date.now(); S.callerTurns = 0;
      S.generating = false; S.audioTimeline = []; S.audioOffset = 0; S.expressionCues = []; S.expressionText = ""; S.userText = ""; S.directoryRequested = false; S.cancelledTools = new Set(); S.toolTimers = new Map(); S.inputSequence = 0; S.directoryToolUsed = false; S.assistantText = ""; S.answer = null; S.directoryRepair = null; S.resetTimelineOnDrain = false; S.ignore = false; S.lastExpression = null; S.vis = null; S.lip = null; S.lipBuf = "";
      var ws = new WebSocket("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=" + encodeURIComponent(tok.token));
      ws.binaryType = "arraybuffer"; // Gemini Live sends JSON as binary frames
      S.ws = ws;
      S.src = ctx.createMediaStreamSource(S.mic);
      var silent = ctx.createGain(); silent.gain.value = 0;
      var gate = makeGate(), resample = makeResampler(ctx.sampleRate), speakerData = new Uint8Array(S.analyser.fftSize);
      silent.connect(ctx.destination);
      function handleMic(samples) {
        if (S !== session || S.ws !== ws || !S.ready || ws.readyState !== 1) return;
        if (!sameConversation(session)) { end(); return; }
        // A scheduled source is not necessarily audible yet. Do not gate a caller
        // during initial buffering, inter-chunk gaps, or after the final sample.
        var audible = audioOffsetAt(heardClock(ctx), S.audioTimeline) !== null;
        if (audible) S.lastAudible = Date.now();
        // On a phone the whole reply counts as playing: gaps between audio chunks and the room's echo tail too.
        var playing = !S.ignore && (audible || (S.avatarOn && window.DrishtiAvatar && window.DrishtiAvatar.speaking) || (phoneSpeaker && (S.generating || Date.now() - (S.lastAudible || 0) < 700))); // after the caller cuts in, nothing is playing: hear them fully
        var cleaned = gate.process(samples, ctx.sampleRate, playing && (!hasAEC || phoneSpeaker));
        var pcm = resample(cleaned);
        if (!pcm.length) return;
        if (S.muted) { pcm.fill(0); S.speechMs = 0; S.held = []; S.bargeIn = false; }
        else if (playing && (!hasAEC || phoneSpeaker) && !S.bargeIn) { // phone speakers leak the voice back into the mic even with echo cancellation
          S.analyser.getByteTimeDomainData(speakerData);
          var speakerSq = 0;
          for (var j = 0; j < speakerData.length; j++) { var v = (speakerData[j] - 128) / 128; speakerSq += v*v; }
          var residualThreshold = Math.min(phoneSpeaker ? 0.05 : 0.032, Math.sqrt(speakerSq / speakerData.length) * (phoneSpeaker ? 0.35 : 0.13));
          var strong = gate.rms > Math.max(Math.min(gate.floor, 0.012) * 2.2, phoneSpeaker ? 0.015 : 0.008, residualThreshold);
          var chunkMs = samples.length / ctx.sampleRate * 1000;
          S.speechMs = strong ? S.speechMs + chunkMs : Math.max(0, S.speechMs - chunkMs);
          S.held.push(pcm); if (S.held.length > Math.ceil(320 / chunkMs)) S.held.shift();
          if (S.speechMs >= (phoneSpeaker ? 150 : 96)) { // a short burst of real speech over the voice, not an echo blip
            S.lastActivity = Date.now(); S.nudges = 0; S.directoryRepair = null; if (S.answer && S.answer.endedAt !== null) cancelAnswer(S);
            // Like a person: the moment the caller starts talking, stop and listen. Their words go to Gemini at once
            // (it interrupts its turn on hearing them); the rest of the old answer is dropped.
            S.held.forEach(function(chunk) { send(ws, { realtimeInput: { audio: { data: b64(chunk), mimeType: "audio/pcm;rate=" + IN_RATE } } }); });
            S.held = [];
            yieldToCaller(ctx);
            return;
          }
          pcm = new Int16Array(pcm.length);
        } else {
          if (gate.speech) { S.lastActivity = Date.now(); S.nudges = 0; S.directoryRepair = null; if (S.answer && S.answer.endedAt !== null) cancelAnswer(S); }
          if (!playing) {
            if (!S.bargeIn && gate.speech && S.speechMs > 0) S.held.forEach(function(chunk) { send(ws, { realtimeInput: { audio: { data: b64(chunk), mimeType: "audio/pcm;rate=" + IN_RATE } } }); });
            S.bargeIn = false; S.speechMs = 0; S.held = [];
          }
        }
        send(ws, { realtimeInput: { audio: { data: b64(pcm), mimeType: "audio/pcm;rate=" + IN_RATE } } });
      }
      if (useWorklet) {
        try {
          S.worklet = new window.AudioWorkletNode(ctx, "drishti-mic-capture", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
          S.worklet.port.onmessage = function(e) { handleMic(e.data); };
          S.src.connect(S.worklet); S.worklet.connect(silent);
        } catch(e) { if (S.worklet) { try { S.worklet.disconnect(); } catch (_) {} S.worklet = null; } }
      }
      if (!S.worklet) {
        S.proc = ctx.createScriptProcessor(2048, 1, 1);
        S.src.connect(S.proc); S.proc.connect(silent);
        S.proc.onaudioprocess = function(e) { e.outputBuffer.getChannelData(0).fill(0); handleMic(e.inputBuffer.getChannelData(0)); };
      }
      var level = new Uint8Array(S.analyser.frequencyBinCount), shown = 0, talk = 0;
      var micAn = ctx.createAnalyser(); micAn.fftSize = 256; S.src.connect(micAn); var micData = new Uint8Array(micAn.frequencyBinCount);
      (function draw() {
        if (S !== session || S.ws !== ws) return;
        if (!sameConversation(S)) { end(); return; }
        S.analyser.getByteTimeDomainData(level); micAn.getByteTimeDomainData(micData);
        var a = 0, m = 0, i;
        for (i = 0; i < level.length; i++) { var v = (level[i] - 128) / 128; a += v * v; }
        for (i = 0; i < micData.length; i++) { var w = (micData[i] - 128) / 128; m += w * w; }
        var lv = Math.min(1, Math.sqrt(Math.max(a, S.muted ? 0 : m) / level.length) * 3.4);
        shown += (lv - shown) * 0.35;
        ui.root.style.setProperty("--lv", shown.toFixed(3));
        if (ui.self) { var me = !S.muted && Math.sqrt(m / micData.length) * 3.4 > 0.1; if (ui.self.dataset.talking !== (me ? "1" : "0")) ui.self.dataset.talking = me ? "1" : "0"; }
        if (ui.callTime && !ui.video.hidden) { if (!S.callStart && S.stateName && S.stateName !== "connecting" && S.stateName !== "error") S.callStart = Date.now(); var secs = S.callStart ? Math.floor((Date.now() - S.callStart) / 1000) : 0, txt = String(Math.floor(secs / 60)).padStart(2, "0") + ":" + String(secs % 60).padStart(2, "0"); if (ui.callTime.textContent !== txt) ui.callTime.textContent = txt; }
        if (S.video) { // the face's mouth follows only the astrologer's own voice, in sync with what is heard
          var heard = heardClock(ctx);
          var offset = audioOffsetAt(heard, S.audioTimeline);
          var mf = offset === null ? null : mouthAt(heard);
          var audibleGain = S.out ? Math.min(1, Math.max(0, S.out.gain.value)) : 1;
          // Visual-only recovery: use actual output energy when timed mouth frames are missing.
          var outputMouth = Math.min(0.65, Math.max(0, (Math.sqrt(a / level.length) - 0.012) * 3.2));
          var tk = mf && mf.o > 0.015 ? mf.o * audibleGain : outputMouth;
          var emotion = expressionAt(offset, S.expressionCues);
          // Keep the face attentive during real pauses; begin speaking only when the
          // queued audio reaches the listener. Do not exaggerate silent mouth movements.
          var briefGap = S.generating && S.faceMood === "speaking" && heard >= S.nextAt && heard - S.nextAt < 0.28;
          var faceMood = offset !== null || briefGap || outputMouth > 0.025 ? "speaking" : S.generating ? "thinking" : S.stateName;
          if (offset === null && !briefGap && outputMouth <= 0.025 && faceMood === "speaking") faceMood = "listening";
          if (faceMood !== S.faceMood && window.DrishtiFace && window.DrishtiFace.mood) {
            window.DrishtiFace.mood(faceMood); S.faceMood = faceMood;
          }
          var expression = briefGap ? (S.lastExpression || "neutral") : emotion;
          if (expression !== S.lastExpression && window.DrishtiFace && window.DrishtiFace.emotion) {
            window.DrishtiFace.emotion(expression); S.lastExpression = expression;
          }
          talk += (tk - talk) * (tk > talk ? 0.6 : 0.3);
          ui.root.style.setProperty("--talk", talk.toFixed(3));
          if (window.DrishtiFace) {
            if (window.DrishtiFace.viseme) window.DrishtiFace.viseme(tk, mf && tk > 0.015 ? mf.w : 0, mf && tk > 0.015 ? mf.f * audibleGain : 0);
            else window.DrishtiFace.level(talk);
            if (window.DrishtiFace.visemeAhead) window.DrishtiFace.visemeAhead(offset !== null ? mouthAhead(heard, audibleGain) : null, offset !== null ? lipHints(heard) : null);
          }
        }
        S.raf = requestAnimationFrame(draw);
      })();

      ws.onopen = function () { if (S.ws === ws) { if (!sameConversation(S)) { end(); return; } verifiedSetup.model = tok.model; send(ws, { setup: verifiedSetup }); } };
      ws.onmessage = function (m) {
        if (S.ws !== ws) return;
        if (!sameConversation(S)) { end(); return; }
        if (typeof Blob !== "undefined" && m.data instanceof Blob) { m.data.text().then(function (txt) { ws.onmessage({ data: txt }); }).catch(function () {}); return; }
        var raw = typeof m.data === "string" ? m.data : (m.data instanceof ArrayBuffer ? new TextDecoder().decode(m.data) : null);
        var ev; try { ev = JSON.parse(raw); } catch (e) { return; }
        if (!ev || typeof ev !== "object") return;
        if (ev.error && ev.error.message) { if (/affective|realtime.?input|activity|unknown name|invalid json|cannot find field/i.test(ev.error.message) && retryWithoutOptional()) return; cleanup(); setState("error"); showError(ev.error.message); return; }
        if (ev.setupComplete != null) {
          clearTimeout(S.timer); S.ready = true; S.retries = 0; setState("listening"); showError("");
          S.lastActivity = Date.now();
          if (!S.restore) {
            // Drishti speaks first.
            var nm = (cfg.getUserName && cfg.getUserName()) || "", birth = cfg.getBirthContext ? cfg.getBirthContext() : null;
            var hasChart = birth ? birth.chartAvailable : !!((cfg.getContext && cfg.getContext()) || "");
            var known = birth && (birth.completeBirthDetails || birth.missingRequired.length < 3);
            var me = (S.persona && S.persona.name) || "Drishti";
            say(ws, "(Call connected. You are " + me + ". " + (nm ? "Greet " + nm + " warmly by name and introduce yourself as " + me : "Greet the caller warmly, introduce yourself as " + me + ", and ask their name") + ", matching the time of day, in your opening " + (cfg.mode === "western" ? "American-accented English" : "Indian-accented Hinglish") + " unless a reply language was set. " + (hasChart ? "Ask what is on their mind; do not volunteer a current transit unless you call the transit tool in this turn." : known ? "Acknowledge that you have their birth details in context; ask what is on their mind. Do not request known fields; only ask for missing or unconfirmed details if needed." : "Ask what is on their mind; request birth details only if needed for a personal reading.") + " One or two short sentences.)");
            S.generating = true; setState("thinking");
          }
          else { S.generating = true; setState("thinking"); say(ws, "(The line dropped for a moment and is back. Don't greet again. Say one short line like 'Sorry, the line dropped. Where were we?')"); }
          S.restore = false;
          clearInterval(S.idleTimer);
          S.idleTimer = setInterval(function () {
            if (S.ws !== ws || !S.ready) return;
            if (!sameConversation(S)) { end(); return; }
            followThrough(S);
            if (S.answer || S.muted || S.stateName !== "listening" || S.sources.size) return;
            if (S.nudges >= NUDGES.length || Date.now() - S.lastActivity < NUDGE_DELAYS[S.nudges]) return;
            S.nudges++; S.lastActivity = Date.now(); finalT("user");
            S.generating = true; setState("thinking"); say(ws, NUDGES[S.nudges - 1]);
          }, 1000);
        }
        if (ev.toolCallCancellation && Array.isArray(ev.toolCallCancellation.ids)) {
          ev.toolCallCancellation.ids.forEach(function(id) { session.cancelledTools.add(id); if (session.answer) session.answer.pending.delete(id); cancelToolTimer(session,id); });
        }
        if (ev.toolCall && ev.toolCall.functionCalls && ev.toolCall.functionCalls.length) {
          S.generating = true; if (!S.sources.size) setState("thinking");
          var answer = session.answer || (session.answer = newAnswer()), calls = ev.toolCall.functionCalls.filter(function(c) { return c.id && c.name; });
          if (answer) { answer.audioAfterTool = false; answer.postToolText = ""; answer.lastProgress = Date.now(); calls.forEach(function(call) { answer.pending.add(call.id); }); }
          // Execute parallel calls concurrently, but acknowledge every call ID
          // together as one protocol response. A hung tool gets a real error.
          Promise.all(calls.map(function(call) {
            var timeout;
            return Promise.race([
              Promise.resolve().then(function() { return S === session && S.ws === ws && sameConversation(session) && !session.cancelledTools.has(call.id) ? runTool(call.name, call.args, call.id) : {error:"Tool call cancelled."}; }),
              new Promise(function(resolve) {
                timeout = setTimeout(function() { resolve({error:"Calculation timed out. Tell the caller what could not be verified; suggest a narrower date range or retry."}); }, 45000);
                session.toolTimers.set(call.id,{timer:timeout,resolve:resolve});
              })
            ]).then(function(result) {
              return {id:call.id,name:call.name,response:{result:compactToolResult(result)}};
            }).catch(function() {
              return {id:call.id,name:call.name,response:{result:{error:"Calculation response failed. Explain the limitation and offer a retry."}}};
            }).finally(function() { clearTimeout(timeout); session.toolTimers.delete(call.id); });
          })).then(function(responses) {
            if (S !== session || S.ws !== ws || !sameConversation(session)) return;
            responses = responses.filter(function(r) { return !session.cancelledTools.has(r.id); });
            if (!responses.length) return;
            if (session.answer === answer) {
              responses.forEach(function(r) { answer.pending.delete(r.id); answer.results.push({name:r.name,result:r.response.result}); });
              if (answer.results.length > 5) answer.results = answer.results.slice(-5);
              answer.lastProgress = Date.now();
              // A turnComplete received before these tool results cannot be
              // the final answer. Give the model time to speak after the result.
              answer.endedAt = null;
              S.generating = true; if (!S.sources.size) setState("thinking");
            }
            send(ws, {toolResponse:{functionResponses:responses}});
          }).catch(function(e) { console.warn("[Drishti voice] tool response failed", e && e.message); });
        }
        var c = ev.serverContent; if (!c) return;
        if (c.interrupted) { cancelAnswer(S); S.directoryRepair = null; S.userText = ""; }
        if (c.inputTranscription && c.inputTranscription.text) {
          S.inputSequence++; S.directoryRepair = null;
          receiveQuestion(S,c.inputTranscription.text); showError("");
          S.userText = joinText(S.userText || "", c.inputTranscription.text).slice(-500);
          if (window.DrishtiAstrologerIntent) S.lastTopic = window.DrishtiAstrologerIntent.topicFrom(S.userText) || S.lastTopic;
          clearTimeout(S.directoryTimer);
          S.directoryTimer = setTimeout(function() { if (S === session && session.active) explicitDirectory(session.userText, session); }, 350);
          S.lastActivity = Date.now(); S.nudges = 0;
          if (isStop(S.userText) && S.sources.size) interrupt();
        }
        if (c.interrupted) {
          stopPlayback(); S.ignore = false; S.generating = false;
          finalT("assistant"); setState("listening");
        } else {
          if (c.outputTranscription && c.outputTranscription.text) {
            S.assistantText = joinText(S.assistantText || "", c.outputTranscription.text).slice(-1200);
            if (S.answer) { S.answer.text = joinText(S.answer.text,c.outputTranscription.text).slice(-4000); if (S.answer.results.length && !S.answer.pending.size) S.answer.postToolText = joinText(S.answer.postToolText,c.outputTranscription.text).slice(-4000); S.answer.lastProgress = Date.now(); }
          }
          if (c.outputTranscription && c.outputTranscription.text && S.textOnly) setSub(joinText(ui.sub.textContent, c.outputTranscription.text).slice(-1400));
          if (c.outputTranscription && c.outputTranscription.text && S.video) {
            var delta = c.outputTranscription.text, offset = durationSeconds(c.outputTranscription.startOffset);
            lipFeed(delta);
            // New text fragments only; don't let a word from the first sentence
            // hold the same expression throughout the entire answer.
            S.expressionText = joinText(S.expressionText || "", delta).slice(-140);
            offset = expressionCueOffset(offset, S.audioOffset, audioOffsetAt(heardClock(ctx), S.audioTimeline));
            var mood = expressionFromText(delta.length > 12 ? delta : S.expressionText);
            var priorCue = S.expressionCues[S.expressionCues.length - 1];
            if (!priorCue || priorCue.mood !== mood) S.expressionCues.push({ at: offset, mood: mood });
            if (S.expressionCues.length > 300) S.expressionCues.shift();
          }
          if (c.modelTurn && c.modelTurn.parts) c.modelTurn.parts.forEach(function(p) {
            if (p.inlineData && p.inlineData.data) {
              S.generating = true;
              if (play(p.inlineData.data, p.inlineData.mimeType)) {
                if (S.answer) { S.answer.audio = true; if (S.answer.results.length && !S.answer.pending.size) S.answer.audioAfterTool = true; S.answer.lastProgress = Date.now(); }
                setState("speaking");
              }
            }
          });
        }
        if (c.generationComplete || c.turnComplete || c.waitingForInput) {
          lipFlush();
          if (S.generating) S.playbackClock.endTurn();
          S.generating = !!(S.answer && S.answer.pending.size);
          if (!S.sources.size && !S.drainTimer) playbackDrained();
        }
        if ((c.waitingForInput || c.turnComplete) && S.answer && !c.interrupted) S.answer.endedAt = Date.now();
        if (c.turnComplete) {
          S.birthTurn=(S.birthTurn||0)+1;
          finalT("user"); finalT("assistant"); S.ignore = false;
          clearTimeout(S.directoryTimer); explicitDirectory(S.userText, session);
          if (!c.interrupted && S.userText && CONNECT_RE.test(S.userText) && !session.bookingOpened && ((session.lastPicks || []).length || /astrolog|jyotish|pandit|acharya|ज्योतिष/i.test(S.userText))) {
            var connectText = S.userText;
            setTimeout(function () { if (S === session && session.active && !session.bookingOpened) resolveAstrologer(connectText, session).then(function (who) { if (S === session) openBooking(session, who); }); }, 1500);
          }
          if (!c.interrupted && !(S.answer && S.answer.retried) && !S.directoryToolUsed && S.userText && window.DrishtiAstrologerIntent && window.DrishtiAstrologerIntent.isRecommendation(S.userText)) {
            var repair = { sequence: S.inputSequence, created: Date.now(), ready: false, names: [] };
            var answer = S.assistantText.toLowerCase();
            S.directoryRepair = repair;
            directoryResult(window.DrishtiAstrologerIntent.topicFrom(S.userText) || session.lastTopic || "general", session).then(function(r) {
              if (S !== session || session.directoryRepair !== repair) return;
              var names = (r.astrologers || []).map(function(a) { return a.name; });
              // Skip correction if the model already spoke a listed surname (case-insensitive).
              if (names.some(function(n) { return answer.includes(n.toLowerCase().split(/\s+/).pop()); })) { session.directoryRepair = null; return; }
              repair.names = names; repair.ready = true; maybeSpeakDirectoryRepair(session);
            });
          }
          if (!c.interrupted && S.userText && S.userText.trim().length > 3) S.callerTurns = (S.callerTurns || 0) + 1;
          maybeRecommendAstrologer(session);
          S.userText = ""; S.assistantText = ""; S.directoryRequested = false; S.directoryToolUsed = false;
          // Do not clear expression data until queued audio has actually played.
          if (!S.sources.size && !S.generating && !S.drainTimer) { S.audioTimeline = []; S.audioOffset = 0; S.expressionCues = []; S.expressionText = ""; }
          else S.resetTimelineOnDrain = true;
        }
      };
      ws.onerror = function () { if (S.ws === ws) showError("Connection me dikkat aa rahi hai…"); };
      ws.onclose = function (closeEv) {
        if (S.ws !== ws) return;
        // Say why the call stopped, so a failed test can be diagnosed from the screen.
        var why = String((closeEv && closeEv.reason) || ""), code = closeEv && closeEv.code;
        try { console.warn("[Drishti voice] closed", code, why); } catch (e) {}
        if (/quota|exceed|resource.?exhausted|rate.?limit|billing/i.test(why)) {
          S.ws = null; S.ready = false; cleanup(); setState("error");
          showError("Google ka free voice limit abhi poora ho gaya hai (" + code + "). Thodi der baad try karein — paid plan par yeh nahi hoga.");
          return;
        }
        if (!S.ready && /affective|realtime_?input|activity|unknown name|invalid json payload|cannot find field/i.test((closeEv && closeEv.reason) || "") && retryWithoutOptional()) return;
        S.ws = null; S.ready = false;
        if (S.retries < 1 && S.active) {
          S.retries++; S.restore = true; finalT("user"); finalT("assistant"); cleanup(); setState("connecting", "Reconnecting…");
          S.retryTimer = setTimeout(function () { if (S.active) { try { S.ctx = new (window.AudioContext || window.webkitAudioContext)(); S.ctx.resume(); } catch (e) {} connect(S.id); } }, 1500);
        } else { cleanup(); setState("error"); showError("Call disconnect ho gayi. Dobara try karein." + (code || why ? " [" + (code || "") + (why ? " · " + why.slice(0, 140) : "") + "]" : "")); }
      };
      S.timer = setTimeout(function () {
        if (S.ws === ws && !S.ready) { if (retryWithoutOptional()) return; cleanup(); setState("error"); showError("Voice setup complete nahi hua. Network ya API key check karein."); }
      }, 20000);
    } catch (e) {
      if (S !== session || S.id !== attempt || !session.active) return;
      cleanup(); setState("error");
      showError(e && e.name === "NotAllowedError" ? "Microphone ki permission allow karein." : e && e.name === "NotFoundError" ? "Microphone nahi mila." : (e && e.message) || "Voice start nahi ho paaya.");
    }
  }

  function start(opts) {
    opts = opts && opts.type ? null : opts; // ignore click events passed in directly
    if (!ui) buildUi();
    if (S && S.active) return;
    var video = !!(opts && opts.video && opts.persona);
    S = { id: (S ? S.id : 0) + 1, active: true, conversationId: cfg.getConversationId ? cfg.getConversationId() : null, video: video, persona: video ? opts.persona : null, buf: { user: null, assistant: null }, sources: new Set(), nextAt: 0, retries: 0, textOnly: false, muted: false, ignore: false, restore: false, nudges: 0 };
    ui.root.hidden = false; document.documentElement.classList.add("lv-open");
    ui.root.classList.toggle("lv-is-video", video); ui.stage.hidden = video; ui.video.hidden = !video;
    ui.face.innerHTML = video ? opts.faceHtml : ""; ui.name.textContent = video ? S.persona.name : "";
    ui.root.setAttribute("aria-label", video ? "Video call with " + S.persona.name : "Drishti live voice");
    ui.brandTitle.textContent = video ? S.persona.name.toUpperCase() : "DRISHTI";
    ui.brandSub.textContent = video ? "AI astrologer · video call" : ui.brandSubText;
    ui.mark.textContent = video ? S.persona.name.replace(/^Acharya /, "").charAt(0) : "D";
    ui.root.style.setProperty("--talk", "0");
    ui.picks.hidden = true; ui.picks.innerHTML = "";
    setTextOnly(false); ui.mute.setAttribute("aria-pressed", "false"); ui.mute.querySelector("small").textContent = "Mute";
    ui.amb.setAttribute("aria-pressed", String(read(AMBIENCE_KEY, "on") !== "off")); setSub("");
    try { cfg.onStart && cfg.onStart(); } catch (e) {}
    // Create the audio engine inside the tap so phones allow playback.
    try { S.ctx = new (window.AudioContext || window.webkitAudioContext)(); S.ctx.resume(); } catch (e) { S.ctx = null; }
    connect(S.id);
    startAvatar(S);
  }
  function end() {
    if (!S || !S.active) return;
    finalT("user"); finalT("assistant");
    S.active = false; S.id++; cleanup();
    if (window.DrishtiAvatar) window.DrishtiAvatar.close();
    if (window.DrishtiFace) window.DrishtiFace.stop();
    ui.root.hidden = true; document.documentElement.classList.remove("lv-open");
    try { cfg.onEnd && cfg.onEnd(); } catch (e) {}
  }

  window.DrishtiLive = {
    init: function (options) {
      cfg = options || {};
      var existing = cfg.button && $(cfg.button);
      if (existing) existing.addEventListener("click", function (e) { e.preventDefault(); e.stopImmediatePropagation(); start(); }, true);
    },
    start: start, end: end,
    _test: { isStop: isStop, joinText: joinText, makeResampler: makeResampler, makeGate: makeGate, durationSeconds: durationSeconds, audioOffsetAt: audioOffsetAt, expressionAt: expressionAt, scheduleStart: scheduleStart, makePlaybackClock: makePlaybackClock, heardClock: heardClock, mouthFrames: mouthFrames, mouthAt: mouthAt, pcmRate: pcmRate, expressionCueOffset: expressionCueOffset, expressionFromText: expressionFromText, placeholderOnly: placeholderOnly, compactToolResult: compactToolResult, explicitSpokenBirth:explicitSpokenBirth, checkAnswer: function(){ if(S) followThrough(S); }, config: function () { return cfg; }, state: function () { return S; }, stop: function () { stopPlayback(); }, setup: function () { var keep = S; S = S || { transcript: [] }; try { return setupMessage({ model: "models/test" }); } finally { S = keep; } } }
  };
})();

