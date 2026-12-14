/* Wires the Gemini Live voice agent into the Vedic chat and adds touch-keyboard Enter handling. */
(function () {
  "use strict";
  if (window.DrishtiLive) {
    window.DrishtiLive.init({
      mode: "vedic", apiBase: "", button: "#voiceAgentToggle",
      getContext: function () {
        try {
          var c = state && state.chart; if (!c) return "";
          return JSON.stringify({ native: { name: state.name, dob: state.dob, time: state.time, place: state.place }, chart: { ascendant: c.ascendant, moonSign: c.moonSign, placements: c.placements, mahadasha: c.mahadasha, dasha: c.dasha } }).slice(0, 7000);
        } catch (e) { return ""; }
      },
      getChatHistory: function () {
        try { return (session.messages || []).slice(-10).map(function (m) { return (m.role === "user" ? "User: " : "Astrologer: ") + String(m.text || m.content || "").slice(0, 400); }).join("\n"); } catch (e) { return ""; }
      },
      getLanguage: function () { try { return $("#languageMode") ? $("#languageMode").value : ""; } catch (e) { return ""; } },
      onTurn: function (role, text) { try { addMessage(text, role === "user" ? "user" : "guide"); } catch (e) {} }
    });
  }
  var box = document.querySelector("#messageInput");
  if (box) {
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    box.setAttribute("enterkeyhint", touch ? "enter" : "send");
    box.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) { if (e.key === "Enter") e.stopImmediatePropagation(); return; }
      if (e.key !== "Enter") { if (/^Arrow/.test(e.key)) e.stopImmediatePropagation(); return; }
      if (touch || e.shiftKey) e.stopImmediatePropagation();
    }, true);
  }
})();
