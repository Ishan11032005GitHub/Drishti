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

  new MutationObserver(updateEmpty).observe(list, { childList: true });
  updateEmpty();

  // Keep the dark/light switch reachable: place it in the sidebar footer (header stays clean on phones).
  var toggle = document.getElementById("themeToggle"), footer = document.querySelector(".sidebar-footer");
  if (toggle && footer) footer.insertBefore(toggle, footer.firstChild);
})();
