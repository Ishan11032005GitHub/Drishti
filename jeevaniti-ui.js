/* Presentation helpers for the Jeevaniti look: empty-state toggle, astrologer cards, theme-switch placement.
   Reads the DOM only — it never touches chat logic, API calls or data. */
(function () {
  "use strict";
  var panel = document.querySelector(".chat-panel");
  var list = document.getElementById("messages");
  if (!panel || !list) return;

  function updateEmpty() {
    var rows = list.querySelectorAll(".message");
    var hasUser = list.querySelector(".message.user");
    panel.setAttribute("data-empty", !hasUser && rows.length <= 1 ? "true" : "false");
  }

  var ASTRO = /^https?:\/\/(?:www\.)?jeevaniti\.(?:com\/pages\/astrologer-|(?:com|onrender\.com)\/astrologers\/)([a-z0-9-]+)\/?(?:[?#].*)?$/i;
  var SKIP = /^(acharya|dr\.?|pt\.?|pandit|shri|sri|mr\.?|ms\.?)$/i;
  function initials(name) {
    var parts = name.split(/\s+/).filter(function (w) { return w && !SKIP.test(w); });
    return ((parts[0] || name || "?").charAt(0) + (parts[1] ? parts[1].charAt(0) : "")).toUpperCase();
  }
  function addCards(row) {
    if (!row.classList.contains("guide") || row.dataset.jvCards) return;
    row.dataset.jvCards = "1";
    var seen = {}, after = row;
    row.querySelectorAll(".bubble a[href]").forEach(function (a) {
      var m = ASTRO.exec(a.getAttribute("href") || "");
      if (!m || seen[m[1]]) return;
      seen[m[1]] = true;
      var name = (a.textContent || "").trim() || m[1].replace(/-/g, " ");
      var card = document.createElement("div");
      card.className = "jv-astro";
      var av = document.createElement("div"); av.className = "jv-av"; av.setAttribute("aria-hidden", "true"); av.textContent = initials(name);
      var nm = document.createElement("div"); nm.className = "jv-name"; nm.textContent = name;
      var badge = document.createElement("span"); badge.className = "jv-badge"; badge.textContent = "✓ Verified by Jeevaniti";
      var book = document.createElement("a"); book.className = "jv-book"; book.textContent = "Book Your Slot";
      book.href = "https://jeevaniti.com/pages/astrologer-" + m[1]; book.target = "_blank"; book.rel = "noopener noreferrer";
      book.setAttribute("aria-label", "Book a slot with " + name);
      card.append(av, nm, badge, book);
      after.insertAdjacentElement("afterend", card); after = card;
      list.scrollTop = list.scrollHeight;
    });
  }

  new MutationObserver(function (records) {
    updateEmpty();
    records.forEach(function (r) { r.addedNodes.forEach(function (n) { if (n.nodeType === 1 && n.classList.contains("message")) addCards(n); }); });
  }).observe(list, { childList: true });
  updateEmpty();
  list.querySelectorAll(".message").forEach(addCards);

  // Keep the dark/light switch reachable: place it in the sidebar footer (header stays clean on phones).
  var toggle = document.getElementById("themeToggle"), footer = document.querySelector(".sidebar-footer");
  if (toggle && footer) footer.insertBefore(toggle, footer.firstChild);
})();
