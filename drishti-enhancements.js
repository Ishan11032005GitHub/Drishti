/*
 * Drishti Vedic bot — fixes layered on top of app.js (loaded after it).
 *
 *  1. Birth details typed in chat ("dob: 31/03/2005, time 11:15 pm, Gonda")
 *     now generate the Kundli automatically instead of looping on
 *     "calculation service unavailable".
 *  2. The Kundli dialog no longer freezes the page on mobile.
 *  3. Replies render bullets, bold and clickable Jeevaniti links.
 *  4. Reply language stays fixed unless the user asks to change it.
 *  5. Voice answers no longer stop after 30–40 seconds.
 *  6. Transit charts are drawn for the native (house 1 = natal Lagna).
 *  7. Sign-in, log-out, per-account history and a fresh chat on every visit.
 */
(function () {
  "use strict";
  const auth = window.DRISHTI_AUTH || null;

  /* ------------------------------------------------------------------ */
  /* 2. Dialogs must live outside the sidebar, which is display:none on  */
  /*    phones. A modal inside a hidden parent made the page inert.      */
  /* ------------------------------------------------------------------ */
  ["birthDetailsDialog"].forEach((id) => {
    const dialog = document.getElementById(id);
    if (dialog && dialog.parentElement !== document.body)
      document.body.append(dialog);
  });
  const safeShowModal = (dialog) => {
    if (dialog && !dialog.open) dialog.showModal();
  };
  openBirthDetails = function () {
    populateProfileForm();
    safeShowModal($("#birthDetailsDialog"));
    setTimeout(() => $("#fullName").focus(), 80);
  };
  ["openKundliForm", "chatKundliButton"].forEach((id) => {
    const button = document.getElementById(id);
    if (!button) return;
    button.addEventListener(
      "click",
      (event) => {
        event.stopImmediatePropagation();
        event.preventDefault();
        button.closest("details")?.removeAttribute("open");
        if (state.chart) openChartGallery();
        else openBirthDetails();
      },
      true,
    );
  });

  /* ------------------------------------------------------------------ */
  /* 3. Rich text: paragraphs, bullet lists, **bold**, safe links.       */
  /* ------------------------------------------------------------------ */
  const LINK_HOSTS = /(^|\.)jeevaniti\.com$/i;
  function safeUrl(raw) {
    try {
      const url = new URL(raw);
      if (!/^https?:$/.test(url.protocol)) return null;
      return LINK_HOSTS.test(url.hostname) ? url.href : null;
    } catch {
      return null;
    }
  }
  function appendInline(parent, text) {
    const pattern =
      /\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])|\*\*([^*]{1,200})\*\*/g;
    let last = 0,
      match;
    while ((match = pattern.exec(text))) {
      if (match.index > last)
        parent.append(document.createTextNode(text.slice(last, match.index)));
      if (match[4]) {
        const strong = document.createElement("strong");
        strong.textContent = match[4];
        parent.append(strong);
      } else {
        const label = match[1] || match[3],
          href = safeUrl(match[2] || match[3]);
        if (href) {
          const link = document.createElement("a");
          link.href = href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.className = "chat-link";
          link.textContent = label;
          parent.append(link);
        } else parent.append(document.createTextNode(label));
      }
      last = pattern.lastIndex;
    }
    if (last < text.length)
      parent.append(document.createTextNode(text.slice(last)));
  }
  function renderRichText(text) {
    const fragment = document.createDocumentFragment(),
      lines = String(text || "").replace(/\r/g, "").split("\n");
    let list = null,
      paragraph = null;
    const close = () => {
      list = null;
      paragraph = null;
    };
    for (const raw of lines) {
      const line = raw.trim(),
        bullet = line.match(/^(?:[-*•●▪]|(\d{1,2})[.)])\s+(.*)$/);
      if (!line) {
        close();
        continue;
      }
      if (bullet) {
        const ordered = Boolean(bullet[1]),
          tag = ordered ? "OL" : "UL";
        if (!list || list.tagName !== tag) {
          list = document.createElement(tag.toLowerCase());
          list.className = "chat-list";
          fragment.append(list);
        }
        paragraph = null;
        const item = document.createElement("li");
        appendInline(item, bullet[2]);
        list.append(item);
        continue;
      }
      list = null;
      if (!paragraph) {
        paragraph = document.createElement("p");
        paragraph.className = "chat-paragraph";
        fragment.append(paragraph);
      } else paragraph.append(document.createElement("br"));
      appendInline(paragraph, line.replace(/^#{1,6}\s+/, ""));
    }
    return fragment;
  }
  window.drishtiRenderRichText = renderRichText;
  addMessage = function (text, role = "guide", meta = "", save = true) {
    const { row, bubble } = createMessageRow(role, role === "user" ? "" : meta);
    if (role === "user")
      bubble.insertBefore(document.createTextNode(text), bubble.firstChild);
    else {
      const body = document.createElement("div");
      body.className = "rich-text";
      body.append(renderRichText(text));
      bubble.insertBefore(body, bubble.firstChild);
    }
    messages.appendChild(row);
    messages.scrollTop = messages.scrollHeight;
    if (role === "user") $("#quickPrompts").hidden = true;
    if (save) saveMessage(text, role);
  };
  addTypedMessage = function (text, role = "guide", meta = "", save = true) {
    const { row, bubble } = createMessageRow(role, ""),
      body = document.createElement("div");
    body.className = "rich-text";
    const content = document.createTextNode("");
    body.append(content);
    bubble.setAttribute("aria-live", "off");
    bubble.appendChild(body);
    messages.appendChild(row);
    const chunks = String(text).match(/\S+\s*/g) || [String(text)],
      pace = Math.max(8, Math.min(22, 24 - chunks.length * 0.12)),
      follow =
        messages.scrollHeight - messages.scrollTop - messages.clientHeight < 140;
    messages.scrollTop = messages.scrollHeight;
    return new Promise((resolve) => {
      let index = 0;
      const reveal = () => {
        content.appendData(chunks[index++] || "");
        if (follow) messages.scrollTop = messages.scrollHeight;
        if (index < chunks.length) return setTimeout(reveal, pace);
        body.replaceChildren(renderRichText(text));
        if (role !== "user" && meta) {
          const small = document.createElement("span");
          small.className = "message-meta";
          small.textContent = meta;
          bubble.appendChild(small);
        }
        bubble.removeAttribute("aria-live");
        if (follow) messages.scrollTop = messages.scrollHeight;
        if (save) saveMessage(text, role);
        resolve(row);
      };
      reveal();
    });
  };

  /* ------------------------------------------------------------------ */
  /* 4. Reply language: fixed unless the user asks to change it.         */
  /* ------------------------------------------------------------------ */
  const REPLY_LANGUAGE_LABELS = {
    english: "English",
    hindi: "Hindi (Devanagari script)",
    hinglish: "Hinglish (Hindi written in Roman/English letters, not Devanagari)",
    marathi: "Marathi",
    bengali: "Bengali",
    gujarati: "Gujarati",
    tamil: "Tamil",
    telugu: "Telugu",
  };
  const HINGLISH_WORDS =
    /\b(?:hai|hain|hoon|hu|kya|kyu|kyun|kaise|kab|mera|meri|mere|mujhe|mujhko|aap|aapka|apna|apne|nahi|nhi|kar|karo|karna|krna|bolo|batao|tha|thi|ho|raha|rahi|samajhna|samjhao|chahiye|kuch|bahut|bohot|accha|acha|shaadi|naukri|paisa|ghar|kab tak|mein|me)\b/gi;
  function requestedLanguage(text) {
    const t = String(text).toLowerCase();
    const verbs =
      "(?:bolo|bol|batao|bataiye|likho|baat karo|baat|jawab|reply|answer|samjhao|samjhaiye|me|mein|mai|में)";
    if (
      new RegExp(`(?:hindi|हिंदी|हिन्दी)\\s*(?:me|mein|mai|में)?\\s*${verbs}`).test(t) ||
      /\b(?:in|reply in|speak in|answer in|talk in|switch to)\s+hindi\b/.test(t)
    )
      return "hindi";
    if (
      /\bhinglish\b/.test(t) ||
      /roman\s*(?:hindi|me|mein)/.test(t)
    )
      return "hinglish";
    if (
      new RegExp(`(?:english|angrezi|अंग्रेजी)\\s*(?:me|mein|mai|में)?\\s*${verbs}`).test(t) ||
      /\b(?:in|reply in|speak in|answer in|talk in|switch to)\s+english\b/.test(t)
    )
      return "english";
    return "";
  }
  function updateLanguagePreference(text) {
    const asked = requestedLanguage(text);
    if (!asked) return false;
    state.language = asked;
    state.languageLocked = true;
    const field = $("#languageMode");
    if (field) field.value = LANGUAGE_LABELS[asked] || "English";
    persist();
    return true;
  }
  function replyLanguage(text) {
    if (state.languageLocked && REPLY_LANGUAGE_LABELS[state.language])
      return REPLY_LANGUAGE_LABELS[state.language];
    if (/[\u0900-\u097F]/.test(text)) { state.language = "hindi"; try { persist(); } catch (e) {} return REPLY_LANGUAGE_LABELS.hindi; }
    if ((String(text).match(HINGLISH_WORDS) || []).length >= 2) {
      state.language = "hinglish"; try { persist(); } catch (e) {}
      return REPLY_LANGUAGE_LABELS.hinglish;
    }
    if (state.language && state.language !== "english")
      return REPLY_LANGUAGE_LABELS[state.language] || "English";
    return "English";
  }
  $("#languageMode")?.addEventListener("change", () => {
    state.languageLocked = true;
    persist();
  });

  /* ------------------------------------------------------------------ */
  /* 1. Birth details from chat → automatic Kundli.                      */
  /* ------------------------------------------------------------------ */
  const MONTHS = {
    jan: 1, january: 1, janvari: 1, janwari: 1,
    feb: 2, february: 2, farvari: 2, farwari: 2, febuary: 2,
    mar: 3, march: 3, marc: 3,
    apr: 4, april: 4, aprail: 4, aprel: 4,
    may: 5, mai: 5, mayi: 5,
    jun: 6, june: 6, joon: 6, jun_: 6,
    jul: 7, july: 7, julai: 7, julaai: 7,
    aug: 8, august: 8, agast: 8, agust: 8,
    sep: 9, sept: 9, september: 9, sitambar: 9, situmbar: 9,
    oct: 10, october: 10, aktubar: 10, oktober: 10,
    nov: 11, november: 11, navambar: 11, novembar: 11,
    dec: 12, december: 12, disambar: 12, december_: 12,
  };
  const MONTH_RE = Object.keys(MONTHS)
    .filter((key) => !key.endsWith("_"))
    .sort((a, b) => b.length - a.length)
    .join("|");
  const pad = (value) => String(value).padStart(2, "0");
  function validDate(year, month, day) {
    const y = Number(year),
      m = Number(month),
      d = Number(day);
    if (!(y >= 1900 && y <= new Date().getFullYear() + 1)) return "";
    const iso = `${y}-${pad(m)}-${pad(d)}`,
      parsed = new Date(`${iso}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === iso
      ? iso
      : "";
  }
  function findDate(text) {
    let match = text.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (match) {
      const iso = validDate(match[1], match[2], match[3]);
      if (iso) return { value: iso, raw: match[0] };
    }
    match = text.match(/\b(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})\b/);
    if (match) {
      const iso =
        validDate(match[3], match[2], match[1]) ||
        validDate(match[3], match[1], match[2]);
      if (iso) return { value: iso, raw: match[0] };
    }
    match = text.match(
      new RegExp(
        `\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s/.,-]*(?:of\\s+)?(${MONTH_RE})[a-z]*[\\s/.,-]*(\\d{4})\\b`,
        "i",
      ),
    );
    if (match) {
      const iso = validDate(match[3], MONTHS[match[2].toLowerCase()], match[1]);
      if (iso) return { value: iso, raw: match[0] };
    }
    match = text.match(
      new RegExp(
        `\\b(${MONTH_RE})[a-z]*[\\s/.,-]*(\\d{1,2})(?:st|nd|rd|th)?[\\s,/-]+(\\d{4})\\b`,
        "i",
      ),
    );
    if (match) {
      const iso = validDate(match[3], MONTHS[match[1].toLowerCase()], match[2]);
      if (iso) return { value: iso, raw: match[0] };
    }
    return null;
  }
  function findTime(text) {
    const lower = text.toLowerCase();
    const period = (hour, suffix, context) => {
      let h = Number(hour);
      const s = String(suffix || "").replace(/\./g, "").toLowerCase(),
        c = String(context || "").toLowerCase();
      if (s === "pm" && h < 12) h += 12;
      if (s === "am" && h === 12) h = 0;
      if (!s) {
        if (/(raat|rat|night|रात)/.test(c) && h >= 6 && h < 12) h += 12;
        else if (/(shaam|sham|evening|शाम)/.test(c) && h < 12) h += 12;
        else if (/(dopahar|dopehar|afternoon|दोपहर)/.test(c) && h < 6) h += 12;
        else if (/(raat|rat|night|रात)/.test(c) && h === 12) h = 0;
      }
      return h;
    };
    let match = lower.match(
      /(?:(subah|savere|morning|raat|rat|night|shaam|sham|evening|dopahar|dopehar|afternoon|सुबह|रात|शाम|दोपहर)\s*(?:ke|को|के)?\s*)?\b(\d{1,2})\s*[:]\s*(\d{2})\s*(a\.?m\.?|p\.?m\.?)?(?:\s*(?:baje|बजे))?(?:\s*(subah|savere|morning|raat|rat|night|shaam|sham|evening|dopahar|afternoon))?/,
    );
    if (!match)
      match = lower.match(
        /(?:(subah|savere|morning|raat|rat|night|shaam|sham|evening|dopahar|dopehar|afternoon|सुबह|रात|शाम|दोपहर)\s*(?:ke|को|के)?\s*)?\b(\d{1,2})[.](\d{2})\s*(a\.?m\.?|p\.?m\.?)/,
      );
    if (match) {
      const h = period(match[2], match[4], `${match[1] || ""} ${match[5] || ""}`),
        m = Number(match[3]);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59)
        return { value: `${pad(h)}:${pad(m)}`, raw: match[0] };
    }
    match = lower.match(
      /(?:(subah|savere|morning|raat|rat|night|shaam|sham|evening|dopahar|afternoon)\s*(?:ke)?\s*)?\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?|baje|बजे)(?:\s*(subah|savere|morning|raat|rat|night|shaam|sham|evening|dopahar|afternoon))?/,
    );
    if (match) {
      const suffix = /baje|बजे/.test(match[3]) ? "" : match[3],
        h = period(match[2], suffix, `${match[1] || ""} ${match[4] || ""}`);
      if (h >= 0 && h <= 23) return { value: `${pad(h)}:00`, raw: match[0] };
    }
    return null;
  }
  const PLACE_LABEL =
    /(?:place\s*of\s*birth|birth\s*-?\s*place|birthplace|pob|location|city|born\s+(?:in|at)|janm\s*-?\s*sthan|janmsthan|janam\s*sthan|जन्म\s*स्थान|place)\s*(?:is|was|:|-|=|hai|tha)?\s*/i;
  const FIELD_STOP =
    /\s*(?:[;|\n]|\b(?:name|naam|dob|date\s*of\s*birth|d\.o\.b|birth\s*date|date|time|tob|birth\s*time|janm\s*samay|samay)\b\s*[:=-]?)/i;
  function cleanPlace(value) {
    let place = String(value || "")
      .split(FIELD_STOP)[0]
      .replace(/^(?:(?:mera|meri|my|is|was|the|in|at|baje|raat|rat|subah|shaam|sham|dopahar|am|pm|ko|ka|ke|ki|ye|yeh|janm|janam|born|date|time)\s+)+/i, "")
      .replace(/\s+(?:tha|thi|hai|h|he|hua|hui|me|mein|mai|में|and|aur)(?:\s.*)?$/i, "")
      .replace(/[\s,.!?;:-]+$/, "")
      .trim();
    if (/\d/.test(place)) place = place.replace(/[\d:/.-]+.*$/, "").trim();
    if (place.length < 2 || place.length > 80) return "";
    if (!/[a-z\u0900-\u097F]/i.test(place)) return "";
    return place.replace(/\s+/g, " ");
  }
  function findPlace(text, hasDateOrTime) {
    const labelled = text.match(new RegExp(PLACE_LABEL.source + "([^\\n;|]+)", "i"));
    if (labelled) {
      const place = cleanPlace(labelled[1]);
      if (place) return place;
    }
    const ke = text.match(
      /\b([A-Za-z][A-Za-z]+(?:\s+[A-Za-z]+){0,2})\s+(?:ke|ka|ki)\s+(?:janm\s*sthan|janmsthan|birth\s*place)/i,
    );
    if (ke) {
      const place = cleanPlace(ke[1]);
      if (place) return place;
    }
    const hua = text.match(
      /\b([A-Za-z][A-Za-z]+(?:\s+[A-Za-z]+){0,2})\s+(?:me|mein|mai)\s+(?:hua|hui|paida|janm|janam|born)/i,
    );
    if (hua) {
      const place = cleanPlace(hua[1]);
      if (place) return place;
    }
    const born = text.match(
      /\b([A-Z][A-Za-z]+(?:[\s,]+[A-Z][A-Za-z]+){0,3})\s+(?:me|mein|mai|में)\s+(?:paida|janm|janam|born)/,
    );
    if (born) return cleanPlace(born[1]);
    if (hasDateOrTime) {
      const at = text.match(
        /\b(?:in|at)\s+([A-Za-z][A-Za-z .'-]+(?:,\s*[A-Za-z][A-Za-z .'-]+){0,2})/,
      );
      if (at) {
        const place = cleanPlace(at[1]);
        if (place && !/^(?:the\s+)?(?:morning|evening|night|afternoon|hospital)$/i.test(place))
          return place;
      }
    }
    return "";
  }
  function findName(text) {
    const match = text.match(
      /(?:\bmy name is|\bmera naam|\bname|\bnaam)\s*(?:is|:|-|=|hai)?\s*([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F .]{1,40})/i,
    );
    if (!match) return "";
    const name = match[1]
      .split(FIELD_STOP)[0]
      .split(/[,]/)[0]
      .replace(/\s+(?:hai|h|he|and|aur)$/i, "")
      .trim();
    return name.length >= 2 && name.split(/\s+/).length <= 4 ? name : "";
  }
  function extractBirthDetails(text) {
    const source = String(text || "");
    const date = findDate(source),
      withoutDate = date ? source.replace(date.raw, " ") : source,
      time = findTime(withoutDate),
      place = findPlace(source, Boolean(date || time)),
      name = findName(source);
    const found = {};
    if (date) found.dob = date.value;
    if (time) found.time = time.value;
    if (place) found.place = place;
    if (name) found.name = name;
    return found;
  }
  window.drishtiExtractBirthDetails = extractBirthDetails;
  function normalizeModelDetails(details) {
    if (!details || typeof details !== "object") return {};
    const out = {};
    if (/^\d{4}-\d{2}-\d{2}$/.test(details.dob || "")) {
      const [y, m, d] = details.dob.split("-");
      if (validDate(y, m, d)) out.dob = details.dob;
    }
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(details.time || "")) out.time = details.time;
    const place = cleanPlace(details.place || "");
    if (place) out.place = place;
    if (details.name && String(details.name).trim().length >= 2)
      out.name = String(details.name).trim().slice(0, 60);
    return out;
  }
  function mergeBirthDetails(found) {
    const keys = ["dob", "time", "place"].filter((key) => found[key]);
    if (!keys.length && !found.name) return { changed: false, identity: false };
    const hadComplete = hasCompleteNative(state),
      identity = keys.some(
        (key) => String(state[key] || "").trim().toLowerCase() !== String(found[key]).trim().toLowerCase(),
      );
    if (identity && hadComplete) {
      // A different native: start from the new details only.
      const keep = {
        language: state.language,
        languageLocked: state.languageLocked,
        utcOffset: 5.5,
      };
      state = { ...keep, name: found.name || "", dob: state.dob, time: state.time, place: state.place };
    }
    keys.forEach((key) => {
      state[key] = found[key];
    });
    if (found.place && identity) {
      delete state.latitude;
      delete state.longitude;
      delete state.timeZone;
      selectedBirthplace = null;
    }
    if (found.name && (!state.name || identity)) state.name = found.name;
    if (identity) {
      state.chart = null;
      delete state.chartError;
      delete state.lastTransit;
    }
    persist();
    updateProfileSummary();
    return { changed: true, identity };
  }

  let kundliInFlight = null;
  async function calculateKundliFromState({ announce = true } = {}) {
    if (!hasCompleteNative(state)) return null;
    if (kundliInFlight) return kundliInFlight;
    kundliInFlight = (async () => {
      try {
        const body = { ...state };
        delete body.chart;
        delete body.lastTransit;
        if (!state.timeZone) delete body.utcOffset;
        const response = await fetch("/api/chart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
          result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok)
          throw Error(
            [result.error, ...(result.details || [])].filter(Boolean).join(": ") ||
              "The Kundli could not be calculated",
          );
        const resolved = result.resolvedPlace;
        if (resolved) {
          state.latitude = resolved.latitude;
          state.longitude = resolved.longitude;
          state.timeZone = resolved.timeZone || "";
          state.utcOffset = resolved.utcOffset;
          state.placeLabel = resolved.label;
        }
        state.chart = result.chart;
        delete state.chartError;
        state.lagna = result.chart.ascendant.sign;
        state.sunSign = result.chart.placements.Sun.sign;
        state.sign = result.chart.moonSign;
        session.title = nativeSessionTitle(state);
        populateProfileForm();
        persist();
        renderChartSummary();
        updateProfileSummary();
        if (announce) {
          const c = state.chart;
          addMessage(
            [
              `Your Kundli is ready${state.name ? `, ${state.name}` : ""}.`,
              `- **Lagna:** ${c.ascendant.sign}`,
              `- **Moon sign:** ${c.moonSign} (${c.nakshatra.name} Pada ${c.nakshatra.pada})`,
              `- **Sun sign:** ${c.placements.Sun.sign}`,
              `- **Mahadasha:** ${c.mahadasha.lord} (${c.mahadasha.start} to ${c.mahadasha.end})`,
              `- **Birthplace used:** ${state.placeLabel || state.place}`,
            ].join("\n"),
            "guide",
            "Personal Kundli ready",
          );
        }
        return state.chart;
      } catch (error) {
        state.chart = null;
        state.chartError = error.message;
        persist();
        renderChartSummary();
        if (announce)
          addMessage(
            [
              "I couldn't prepare the Kundli with these details. Please check:",
              `- **Date of birth:** ${state.dob || "missing"}`,
              `- **Birth time:** ${state.time || "missing"}`,
              `- **Birthplace:** ${state.place || "missing"} (add the district or state if it's a small town)`,
              "",
              "You can also tap **Kundli** and pick the city from the list.",
            ].join("\n"),
            "guide",
            "Kundli needs attention",
          );
        return null;
      } finally {
        kundliInFlight = null;
      }
    })();
    return kundliInFlight;
  }
  window.drishtiCalculateKundli = calculateKundliFromState;

  // Form submit: same session rules as before, but uses the shared calculator
  // (which geocodes any typed birthplace) and never leaves the page inert.
  $("#birthForm").addEventListener(
    "submit",
    async (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const nextProfile = profile(),
        changed = nativeIdentityChanged(state, nextProfile);
      if (changed) {
        persist();
        state = { ...nextProfile, languageLocked: state.languageLocked };
        session = blankSession(nativeSessionTitle(nextProfile));
        sessions.unshift(session);
        activeSessionId = session.id;
        session.profile = nativeProfileSnapshot();
        session.chart = null;
        restore();
      } else {
        Object.assign(state, nextProfile);
        if (hasCompleteNative(state)) session.title = nativeSessionTitle(state);
      }
      delete state.lastTransit;
      if (changed) state.chart = null;
      persist();
      updateProfileSummary();
      renderChartSummary();
      const missing = requiredBirthContext(),
        button = $('#birthForm button[type="submit"]');
      if (missing.length) {
        $("#cityHelp").textContent = `Please add: ${missing.join(", ")}.`;
        return;
      }
      button.disabled = true;
      button.textContent = "Calculating Kundli...";
      $("#birthDetailsDialog").close();
      showTyping();
      const chart = await calculateKundliFromState({ announce: true });
      $("#typing")?.remove();
      button.disabled = false;
      button.textContent = "Recalculate personal Kundli";
      if (chart) safeShowModal($("#chartDialog"));
    },
    true,
  );

  /* ------------------------------------------------------------------ */
  /* Consultation payload: chart status + fixed reply language.          */
  /* ------------------------------------------------------------------ */
  const STALE_REPLY =
    /calculation (?:service|module)|backend calculation|verified calculation service|chart data are (?:still )?missing|ganana .*uplabdh|गणना .*उपलब्ध|calculation data load/i;
  semanticHistory = function () {
    return [...(session.turns || []), ...(session.voiceTurns || [])]
      .filter((turn) => !(turn.role !== "user" && STALE_REPLY.test(turn.text || "")))
      .sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")))
      .slice(-24)
      .map((turn) => ({
        role: turn.role === "guide" || turn.role === "assistant" ? "assistant" : "user",
        content: turn.text,
      }));
  };
  function chartStatus() {
    if (state.chart) return { state: "ready" };
    if (kundliInFlight) return { state: "calculating" };
    const missing = requiredBirthContext(),
      known = ["name", "dob", "time", "place"]
        .filter((key) => state[key])
        .map((key) => ({ name: "name", dob: "date of birth", time: "birth time", place: "birthplace" })[key]);
    if (!missing.length && state.chartError)
      return { state: "calculation-failed", reason: state.chartError, known };
    return { state: "missing-details", missing, known };
  }
  semanticConsultation = async function (text, channel = "chat", requestedTransits = null) {
    const payload = {
      message: text,
      conversation: {
        sessionId: session.id,
        continuation: semanticHistory().length > 0,
        activeDomain: session.active || null,
        channel,
        userCorrection: isAstrologyCorrection(text),
        replyLanguage: replyLanguage(text),
      },
      chartStatus: chartStatus(),
      language: state.language || "english",
      profile: {
        name: state.name || "",
        birthDate: state.dob,
        birthTime: state.time,
        birthplace: state.placeLabel || state.place,
        timeZone: state.utcOffset ?? 5.5,
      },
      history: semanticHistory(),
      memory: session.memory?.statements?.slice(-12) || [],
      chart: semanticChartContext(),
      transit: state.lastTransit
        ? {
            targetUtc: state.lastTransit.targetUtc,
            conventions: state.lastTransit.conventions,
            ascendant: state.lastTransit.ascendant,
            moonSign: state.lastTransit.moonSign,
            placements: state.lastTransit.placements,
            derived: state.lastTransit.derived,
          }
        : null,
      requestedTransits,
    };
    const response = await fetch("/api/consult", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (
        result.code === "SEMANTIC_REASONING_NOT_CONFIGURED" ||
        result.code === "GEMINI_BILLING_REQUIRED"
      )
        return {
          unavailable: true,
          answer:
            "I'm having trouble replying right now. Your conversation is saved — please try again in a minute.",
        };
      throw Error(result.error || "Semantic consultation failed");
    }
    if (result.plan?.lifeDomain && result.plan.lifeDomain !== "general")
      session.active = result.plan.lifeDomain;
    return result.plan;
  };

  function bulletList(items) {
    return items.map((item) => `- ${item}`).join("\n");
  }
  function missingDetailsPrompt() {
    const missing = requiredBirthContext();
    return `To prepare your Kundli I need:\n${bulletList(
      missing.map((item) => item.charAt(0).toUpperCase() + item.slice(1)),
    )}\n\nType them here (for example: 31/03/2005, 11:15 PM, Gonda) or tap **Kundli** to use the form.`;
  }

  async function answer(clean, channel) {
    await recalculateChartForVerification(clean);
    const requestedTransits = state.chart ? await ensureQuestionTransits(clean) : null;
    if (
      requestedTransits?.status === "unavailable" &&
      (requiresTransitVerification(clean) || requestedTransits.correction)
    )
      return {
        text: "I couldn't verify the transit positions for that period just now, so I won't guess them. Please ask again in a moment.",
      };
    let plan = await semanticConsultation(clean, channel, requestedTransits);
    // Gemini also extracts birth details from the whole conversation.
    if (!state.chart && plan?.birthDetails) {
      const before = requiredBirthContext().length,
        merged = mergeBirthDetails(normalizeModelDetails(plan.birthDetails));
      if (merged.changed && hasCompleteNative(state) && before) {
        const chart = await calculateKundliFromState({ announce: channel === "chat" });
        if (chart) plan = await semanticConsultation(clean, channel, null);
      }
    }
    return { text: plan?.answer || coherentLocalResponse(clean), plan };
  }

  send = function (text) {
    if (!String(text || "").trim()) return;
    const clean = text.trim();
    addMessage(clean, "user");
    input.value = "";
    input.style.height = "auto";
    updateLanguagePreference(clean);
    learnFacts(clean);
    const found = extractBirthDetails(clean),
      merged = mergeBirthDetails(found);
    showTyping();
    setTimeout(async () => {
      try {
        if (
          hasCompleteNative(state) &&
          (!state.chart || merged.identity) &&
          (merged.changed || wantsKundli(clean) || !state.chartError)
        ) {
          $("#typing")?.remove();
          showTyping();
          await calculateKundliFromState({ announce: true });
          $("#typing")?.remove();
          showTyping();
        }
        if (wantsKundli(clean) && !state.chart && requiredBirthContext().length) {
          $("#typing")?.remove();
          await deliverAssistantReply(missingDetailsPrompt(), clean, "Kundli details");
          openBirthDetails();
          return;
        }
        const onlyDetails =
          merged.changed &&
          clean.replace(/[^a-z\u0900-\u097F]/gi, "").length < 90 &&
          !/[?]|\b(?:kya|kaise|kab|when|what|how|will|should|career|shaadi|marriage|job|foreign|videsh)\b/i.test(clean);
        const previousQuestion = [...session.turns]
          .reverse()
          .find(
            (turn) =>
              turn.role === "user" &&
              turn.text !== clean &&
              !Object.keys(extractBirthDetails(turn.text)).length,
          )?.text;
        const question =
          onlyDetails && state.chart && previousQuestion
            ? `${clean}\n\n(Birth details are now complete and the Kundli is ready. Please answer my earlier question: "${previousQuestion}")`
            : clean;
        if (onlyDetails && state.chart && !previousQuestion) {
          $("#typing")?.remove();
          await deliverAssistantReply(
            "What would you like to explore first?\n- Career\n- Marriage and relationships\n- Money\n- Foreign travel, study or settlement",
            clean,
          );
          return;
        }
        if (onlyDetails && !state.chart && requiredBirthContext().length) {
          $("#typing")?.remove();
          await deliverAssistantReply(missingDetailsPrompt(), clean, "Kundli details");
          return;
        }
        const result = await answer(question, "chat");
        pendingVoiceQuery = result.plan?.answer ? "" : clean;
        $("#typing")?.remove();
        await deliverAssistantReply(result.text, clean);
      } catch (error) {
        console.error("Drishti response error", error);
        $("#typing")?.remove();
        await deliverAssistantReply(coherentLocalResponse(clean), clean);
      }
    }, 120);
  };

  sendVoice = function (text) {
    if (!String(text || "").trim()) return;
    setVoiceState("thinking");
    setVoiceStatus("Let me think about that...");
    setVoiceTranscript(text);
    updateLanguagePreference(text);
    mergeBirthDetails(extractBirthDetails(text));
    setTimeout(async () => {
      try {
        if (hasCompleteNative(state) && !state.chart)
          await calculateKundliFromState({ announce: false });
        const result = await answer(text, "voice");
        pendingVoiceQuery = result.plan?.answer ? "" : text;
        rememberVoiceExchange(text, result.text);
        speakResponse(result.text, text);
      } catch (error) {
        console.error("Drishti voice error", error);
        pendingVoiceQuery = text;
        const fallback = coherentLocalResponse(text);
        rememberVoiceExchange(text, fallback);
        speakResponse(fallback, text);
      }
    }, 120);
  };

  /* ------------------------------------------------------------------ */
  /* 5. Voice: answers kept stopping after 30–40 seconds.                */
  /*  - Utterances were garbage-collected mid-answer (Chrome then never   */
  /*    fires onend) → keep references.                                 */
  /*  - Chrome desktop silently stops long speech → pause/resume keep-alive. */
  /*  - The microphone heard Drishti's own voice and "interrupted" it    */
  /*    (that is why transcription kept going). On phones we no longer  */
  /*    listen while speaking; on desktop only a clear, non-echo phrase  */
  /*    interrupts. Tap the orb or say "stop" to interrupt.            */
  /* ------------------------------------------------------------------ */
  const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const liveUtterances = [];
  let keepAliveTimer = null;
  const baseBeginListening = beginListening;
  beginListening = function (allowDuringSpeech = false) {
    if (allowDuringSpeech && IS_MOBILE) return;
    return baseBeginListening(allowDuringSpeech);
  };
  const baseIntentional = isLikelyIntentionalSpeech;
  isLikelyIntentionalSpeech = function (text, confidence = 0, duringPlayback = false, isFinal = false) {
    if (duringPlayback) {
      const words = normalizeVoiceWords(text);
      return isFinal && words.length >= 4 && confidence >= 0.7 && hasSustainedVoiceEnergy(400);
    }
    return baseIntentional(text, confidence, duringPlayback, isFinal);
  };
  isLikelyVoiceEcho = function (heard) {
    if (!voiceSpeaking || !activeSpokenText) return false;
    const heardWords = normalizeVoiceWords(heard);
    if (!heardWords.length) return true;
    const spoken = new Set(normalizeVoiceWords(activeSpokenText)),
      overlap = heardWords.filter((word) => spoken.has(word)).length;
    return overlap / heardWords.length >= 0.45;
  };
  speechChunks = function (text) {
    const clean = String(text)
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/https?:\/\/\S+/g, "")
        .replace(/[*#_`•]/g, "")
        .replace(/^\s*-\s+/gm, "")
        .replace(/\n+/g, ". ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 6000),
      sentences = clean.match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g) || [clean],
      chunks = [];
    for (const sentence of sentences) {
      const part = sentence.trim();
      if (!part) continue;
      if (part.length > 180) {
        part.split(/(?<=[,;:])\s+/).forEach((piece) => chunks.push(piece));
        continue;
      }
      if (!chunks.length || `${chunks.at(-1)} ${part}`.length > 180) chunks.push(part);
      else chunks[chunks.length - 1] += ` ${part}`;
    }
    return chunks.filter(Boolean);
  };
  function stopKeepAlive() {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
  speakResponse = function (text) {
    if (!voiceAgentEnabled) return;
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      setVoiceState("error");
      setVoiceStatus("Spoken playback is unavailable in this browser.");
      setVoiceTranscript("Open Drishti in current Chrome or Edge to hear voice answers.");
      queueVoiceListening(800);
      return;
    }
    stopListening();
    clearTimeout(voicePlaybackWatchdog);
    stopKeepAlive();
    const runId = ++speechRunId,
      spoken = conversationalVoiceText(text),
      chunks = speechChunks(spoken),
      language = speechLanguage(),
      preferred = preferredVoice(language);
    if (!chunks.length) {
      voiceSpeaking = false;
      queueVoiceListening();
      return;
    }
    activeSpokenText = spoken;
    synth.cancel();
    voiceSpeaking = true;
    setVoiceState("speaking");
    setVoiceStatus("Drishti is answering...");
    setVoiceTranscript(IS_MOBILE ? "Tap the circle to interrupt." : "Say “stop” or tap the circle to interrupt.");
    if (!IS_MOBILE) beginListening(true);
    // Chrome desktop stops speaking after ~15s unless nudged. Android must not be paused.
    if (!IS_MOBILE)
      keepAliveTimer = setInterval(() => {
        if (runId !== speechRunId) return stopKeepAlive();
        if (synth.speaking && !synth.paused) {
          synth.pause();
          synth.resume();
        }
      }, 9000);
    const finish = () => {
      if (runId !== speechRunId) return;
      clearTimeout(voicePlaybackWatchdog);
      stopKeepAlive();
      liveUtterances.length = 0;
      voiceSpeaking = false;
      activeSpokenText = "";
      pendingVoiceQuery = "";
      setVoiceState("listening");
      setVoiceStatus("I am listening.");
      setVoiceTranscript("Continue from where we left off.");
      queueVoiceListening(350);
    };
    const play = (index, retry = false) => {
      if (runId !== speechRunId || !voiceAgentEnabled) return;
      if (index >= chunks.length) return finish();
      let started = false,
        done = false;
      const next = () => {
        if (done) return;
        done = true;
        clearTimeout(voicePlaybackWatchdog);
        play(index + 1, false);
      };
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      liveUtterances.push(utterance); // prevent garbage collection mid-sentence
      utterance.lang = language;
      utterance.voice = retry ? null : preferred;
      utterance.rate = 0.95;
      utterance.pitch = 0.9;
      utterance.volume = 1;
      utterance.onstart = () => {
        started = true;
        setVoiceStatus("Drishti is speaking...");
        clearTimeout(voicePlaybackWatchdog);
        // If onend never arrives (a known Chrome bug), move on anyway.
        voicePlaybackWatchdog = setTimeout(
          () => {
            if (runId === speechRunId && !done) {
              if (synth.speaking) synth.cancel();
              next();
            }
          },
          Math.max(7000, chunks[index].length * 120),
        );
      };
      utterance.onend = next;
      utterance.onerror = (event) => {
        if (done || runId !== speechRunId) return;
        if (event.error === "interrupted" || event.error === "canceled") return;
        if (!retry) {
          done = true;
          clearTimeout(voicePlaybackWatchdog);
          setTimeout(() => play(index, true), 120);
        } else next();
      };
      voicePlaybackWatchdog = setTimeout(() => {
        if (started || runId !== speechRunId || done) return;
        synth.cancel();
        done = true;
        if (!retry) play(index, true);
        else play(index + 1, false);
      }, 3000);
      synth.speak(utterance);
    };
    setTimeout(() => play(0, false), 120);
  };
  const baseStop = stopSpokenAnswer;
  stopSpokenAnswer = function () {
    stopKeepAlive();
    baseStop();
    queueVoiceListening(300);
  };
  $("#voiceStage")?.addEventListener("click", () => {
    if (voiceSpeaking) stopSpokenAnswer();
  });
  const voiceHint = document.querySelector(".voice-hint");
  if (voiceHint)
    voiceHint.textContent = IS_MOBILE
      ? "Tap the circle to interrupt Drishti while it is speaking."
      : "Say “stop” or tap the circle to interrupt Drishti.";
  const baseTurnOff = turnOffVoiceAgent;
  turnOffVoiceAgent = function () {
    stopKeepAlive();
    baseTurnOff();
  };

  /* ------------------------------------------------------------------ */
  /* 6. Transit charts for the native: house 1 = natal Lagna.            */
  /* ------------------------------------------------------------------ */
  function nativeTransitChart(transit, anchor, key, name, focus) {
    const index = anchor.signIndex;
    return {
      ...transit,
      key,
      name,
      focus,
      ascendant: {
        ...anchor,
        signIndex: index,
        sign: anchor.sign,
        longitude: anchor.longitude,
        degree: anchor.degree,
      },
      placements: Object.fromEntries(
        Object.entries(transit.placements).map(([planet, item]) => [
          planet,
          { ...item, house: ((item.signIndex - index + 12) % 12) + 1 },
        ]),
      ),
    };
  }
  renderTransitCharts = function (transit) {
    state.lastTransit = transit;
    persist();
    const gallery = $("#transitGallery"),
      natal = state.chart;
    gallery.innerHTML = "";
    if (natal) {
      const lagna = nativeTransitChart(
          transit,
          natal.ascendant,
          "Gochar",
          `${natal.ascendant.sign} Lagna`,
          "Transits from your natal Lagna",
        ),
        moon = nativeTransitChart(
          transit,
          natal.placements.Moon,
          "Gochar",
          `${natal.moonSign} Chandra`,
          "Transits from your natal Moon",
        );
      gallery.append(
        transitCard(
          createVargaSvg(lagna),
          `Transits for your ${natal.ascendant.sign} Lagna`,
          "House 1 is your natal Lagna; planets show where they are transiting now",
          "rectangular",
          lagna,
        ),
        transitCard(
          createVargaSvg(moon),
          `Transits from your Moon (${natal.moonSign})`,
          "Chandra Lagna gochar, used for Sade Sati and day-to-day effects",
          "rectangular",
          moon,
        ),
        transitCard(
          createCircularTransitSvg({ ...transit, ascendant: natal.ascendant }),
          "Transit wheel with your houses",
          "Exact sidereal longitudes; house numbers counted from your natal Lagna",
          "circular",
          { key: "Gochar-Wheel", name: natal.ascendant.sign },
        ),
      );
      $("#transitStatus").textContent =
        `Transits for ${new Date(transit.targetUtc).toLocaleString()} shown on your ${natal.ascendant.sign} Lagna. “R” marks retrograde.`;
    } else {
      const rectangular = {
        ...transit,
        key: "Transit-Rectangular",
        name: "North-Indian",
        focus: "Selected sky positions",
      };
      gallery.append(
        transitCard(createVargaSvg(rectangular), "Rectangular transit chart", "Generate your Kundli to see transits on your own houses", "rectangular", rectangular),
        transitCard(createCircularTransitSvg(transit), "Circular transit chart", "Zodiac wheel with exact sidereal longitudes", "circular", { key: "Transit-Circular", name: "Zodiac-Wheel" }),
      );
      $("#transitStatus").textContent = `Calculated for ${new Date(transit.targetUtc).toLocaleString()}. Generate your Kundli to see these on your own houses.`;
    }
    renderTransitInsights(transit);
    renderConsultationEvidence();
  };

  /* ------------------------------------------------------------------ */
  /* 7. Accounts: per-user history, remote delete, logout, fresh chat.   */
  /* ------------------------------------------------------------------ */
  const baseDelete = deleteSession;
  deleteSession = function (id) {
    const existed = sessions.some((item) => item.id === id);
    baseDelete(id);
    if (existed && accessToken && !sessions.some((item) => item.id === id))
      cloudRequest(`/api/consultations/${id}`, { method: "DELETE" }).catch(() => {});
  };
  authenticateAccount = async function (action) {
    const email = $("#accountEmail").value.trim(),
      password = $("#accountPassword").value,
      status = $("#accountStatus");
    status.textContent = action === "register" ? "Creating your account..." : "Signing in...";
    try {
      const response = await fetch(`/api/auth/${action}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        }),
        result = await response.json();
      if (!response.ok) throw Error(result.error || "Account service is unavailable.");
      if (auth) auth.setToken(result.token, result.user);
      else location.reload();
    } catch (error) {
      status.textContent = error.message;
    }
  };
  $("#logoutAccount")?.addEventListener(
    "click",
    (event) => {
      event.stopImmediatePropagation();
      if (auth) auth.logout();
    },
    true,
  );
  if (auth?.user && accessToken) {
    updateAccountUi(auth.user.name || auth.user.email);
    const label = $("#sidebarProfileName");
    if (label) label.textContent = auth.user.name || auth.user.email || "Account";
  }

  // Every visit opens a fresh chat (like ChatGPT); earlier chats stay in history.
  function startFreshChat() {
    if (session.turns.some((turn) => turn.role === "user")) createConsultation();
  }
  if (accessToken) {
    // loadCloudHistory() (in app.js) selects the last chat once it finishes.
    const baseLoad = loadCloudHistory;
    let firstLoad = true;
    loadCloudHistory = async function () {
      await baseLoad();
      if (firstLoad) {
        firstLoad = false;
        startFreshChat();
      }
    };
  }
  startFreshChat();

  /* Enter sends only with a hardware keyboard; on touch devices Enter/arrow keys never send. */
  (function () {
    var box = document.querySelector("#messageInput");
    if (!box) return;
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    box.setAttribute("enterkeyhint", touch ? "enter" : "send");
    box.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) { if (e.key === "Enter") e.stopImmediatePropagation(); return; }
      if (e.key !== "Enter") { if (/^Arrow/.test(e.key)) e.stopImmediatePropagation(); return; }
      if (touch || e.shiftKey) e.stopImmediatePropagation();
    }, true);
  })();

  /* ---------- Live voice (Gemini Live, VOX-style) ---------- */
  (function () {
    if (!window.DrishtiLive) return;
    function chartFacts() {
      try {
        var c = state && state.chart; if (!c) return "";
        var pick = { ascendant: c.ascendant, moonSign: c.moonSign, placements: c.placements, mahadasha: c.mahadasha, dasha: c.dasha };
        var p = state.profile || state;
        return JSON.stringify({ native: { name: state.name || (p && p.name) || "", dob: state.dob, time: state.time, place: state.place }, chart: pick }).slice(0, 7000);
      } catch (e) { return ""; }
    }
    function chatHistory() {
      try { return (session.messages || []).slice(-10).map(function (m) { return (m.role === "user" ? "User: " : "Astrologer: ") + String(m.content || m.text || "").slice(0, 400); }).join("\n"); } catch (e) { return ""; }
    }
    window.DrishtiLive.init({
      mode: "vedic", apiBase: "", button: "#voiceAgentToggle",
      getContext: chartFacts, getChatHistory: chatHistory,
      getLanguage: function () { try { return replyLanguage(""); } catch (e) { return ""; } },
      onTurn: function (role, text) {
        try { addMessage(text, role === "user" ? "user" : "guide"); } catch (e) {}
        try { if (role === "user") updateLanguagePreference(text), replyLanguage(text); } catch (e) {}
      }
    });
  })();
})();
