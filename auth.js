/*
 * Drishti shared sign-in guard (used by the Vedic and Western bots).
 *
 * - Accepts a token handed over from the landing page as  #auth=<token>.
 * - Keeps this browser's saved chats scoped to the signed-in account:
 *   when the account changes (or signs out) the previous account's local
 *   chats are removed, so one person never sees another person's history.
 * - Redirects to the separate login page when sign-in is required.
 * - Adds a "Log out" button to the top bar.
 *
 * Configure before this script with window.DRISHTI_AUTH_CONFIG = {
 *   apiBase: "",               // origin of the account API ("" = same origin)
 *   loginUrl: "",              // optional; otherwise read from /api/client-config
 *   localPrefixes: ["jeevaniti"], // localStorage keys that hold private chats
 *   sessionKey: "jeevanitiAccessToken" // legacy sessionStorage token key
 * }
 */
(function () {
  "use strict";
  var TOKEN_KEY = "drishtiAuthToken",
    USER_KEY = "drishtiAuthUser",
    OWNER_KEY = "drishtiOwner";
  var cfg = window.DRISHTI_AUTH_CONFIG || {};
  var apiBase = String(cfg.apiBase || "").replace(/\/+$/, "");
  var prefixes = cfg.localPrefixes || ["jeevaniti"];
  var root = document.documentElement;
  root.classList.add("auth-pending");

  function store(kind) {
    try {
      return window[kind];
    } catch (error) {
      return null;
    }
  }
  var local = store("localStorage"),
    session = store("sessionStorage");
  function get(key) {
    try {
      return (local && local.getItem(key)) || "";
    } catch (error) {
      return "";
    }
  }
  function set(key, value) {
    try {
      if (local) local.setItem(key, value);
    } catch (error) {}
  }
  function remove(key) {
    try {
      if (local) local.removeItem(key);
    } catch (error) {}
  }
  function decode(token) {
    try {
      var part = String(token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      while (part.length % 4) part += "=";
      return JSON.parse(decodeURIComponent(escape(atob(part))));
    } catch (error) {
      return null;
    }
  }
  function wipePrivateData() {
    try {
      if (!local) return;
      Object.keys(local)
        .filter(function (key) {
          var lower = key.toLowerCase();
          return prefixes.some(function (prefix) {
            return lower.indexOf(prefix.toLowerCase()) === 0;
          });
        })
        .forEach(function (key) {
          local.removeItem(key);
        });
    } catch (error) {}
    try {
      if (session && cfg.sessionKey) session.removeItem(cfg.sessionKey);
    } catch (error) {}
  }

  // 1. Token handed over from the landing page.
  var match = location.hash.match(/(?:^#|&)auth=([^&]+)/);
  if (match) {
    set(TOKEN_KEY, decodeURIComponent(match[1]));
    var rest = location.hash
      .replace(/(?:^#|&)auth=[^&]+/, "")
      .replace(/^#?&/, "#");
    history.replaceState(
      null,
      "",
      location.pathname + location.search + (rest === "#" ? "" : rest),
    );
  }

  var freshStart = /(?:^#|&)fresh=1/.test(location.hash) || Boolean(match);
  if (/(?:^#|&)fresh=1/.test(location.hash)) {
    var cleaned = location.hash.replace(/(?:^#|&)fresh=1/, "").replace(/^#?&/, "#");
    history.replaceState(
      null,
      "",
      location.pathname + location.search + (cleaned === "#" ? "" : cleaned),
    );
  }
  var token = get(TOKEN_KEY),
    claims = token ? decode(token) : null;
  if (!claims || !claims.sub || (claims.exp && claims.exp * 1000 < Date.now())) {
    if (token) remove(TOKEN_KEY);
    token = "";
    claims = null;
  }

  // 2. Keep saved chats private to the account that is signed in.
  var owner = (claims && claims.sub) || "";
  if (get(OWNER_KEY) !== owner) {
    wipePrivateData();
    if (owner) set(OWNER_KEY, owner);
    else remove(OWNER_KEY);
  }
  try {
    if (session && cfg.sessionKey) {
      if (token) session.setItem(cfg.sessionKey, token);
      else session.removeItem(cfg.sessionKey);
    }
  } catch (error) {}

  var cachedUser = null;
  try {
    cachedUser = JSON.parse(get(USER_KEY) || "null");
  } catch (error) {}
  var auth = {
    token: token,
    claims: claims,
    user:
      cachedUser && claims && cachedUser.id === claims.sub
        ? cachedUser
        : claims
          ? { id: claims.sub, email: claims.email || "", name: claims.name || "" }
          : null,
    apiBase: apiBase,
    loginUrl: cfg.loginUrl || "",
    accountsEnabled: false,
    freshStart: freshStart,
    modes: cfg.modes || {},
    currentMode: cfg.currentMode || "",
    modeUrl: function (mode) {
      var url = auth.modes[mode];
      if (!url) return "";
      return (
        String(url).replace(/#.*$/, "") +
        (auth.token ? "#auth=" + encodeURIComponent(auth.token) + "&fresh=1" : "")
      );
    },
    request: function (path, options) {
      options = options || {};
      var headers = Object.assign(
        { "Content-Type": "application/json" },
        options.headers || {},
      );
      if (auth.token) headers.Authorization = "Bearer " + auth.token;
      return fetch(apiBase + path, Object.assign({}, options, { headers: headers })).then(
        function (response) {
          return response
            .json()
            .catch(function () {
              return {};
            })
            .then(function (body) {
              if (response.status === 401 && auth.token) auth.expire();
              if (!response.ok) {
                var error = new Error(body.error || "Request failed (" + response.status + ")");
                error.status = response.status;
                throw error;
              }
              return body;
            });
        },
      );
    },
    loginRedirect: function (reason) {
      if (!auth.loginUrl) return false;
      var target =
        auth.loginUrl +
        (auth.loginUrl.indexOf("?") === -1 ? "?" : "&") +
        "next=" +
        encodeURIComponent(location.origin + location.pathname) +
        (reason ? "&" + reason + "=1" : "");
      location.replace(target);
      return true;
    },
    expire: function () {
      remove(TOKEN_KEY);
      remove(USER_KEY);
      wipePrivateData();
      remove(OWNER_KEY);
      auth.token = "";
      if (!auth.loginRedirect("expired")) location.reload();
    },
    logout: function () {
      var finish = function () {
        remove(TOKEN_KEY);
        remove(USER_KEY);
        wipePrivateData();
        remove(OWNER_KEY);
        auth.token = "";
        if (auth.loginUrl) {
          location.replace(
            auth.loginUrl +
              (auth.loginUrl.indexOf("?") === -1 ? "?" : "&") +
              "logout=1",
          );
        } else location.reload();
      };
      if (!auth.token) return finish();
      fetch(apiBase + "/api/auth/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + auth.token },
      })
        .catch(function () {})
        .then(finish, finish);
    },
    setToken: function (nextToken, user) {
      set(TOKEN_KEY, nextToken);
      if (user) set(USER_KEY, JSON.stringify(user));
      location.reload();
    },
  };
  window.DRISHTI_AUTH = auth;

  function reveal() {
    root.classList.remove("auth-pending");
  }
  setTimeout(reveal, 6000);

  function displayName() {
    var user = auth.user || {};
    return user.name || user.email || "Account";
  }
  function addModeSwitch(host) {
    if (document.getElementById("drishtiModeSwitch")) return;
    var names = { vedic: "Vedic", western: "Western" };
    var keys = Object.keys(names).filter(function (key) {
      return key === auth.currentMode || auth.modes[key];
    });
    if (keys.length < 2) return;
    var group = document.createElement("div");
    group.className = "mode-switch";
    group.id = "drishtiModeSwitch";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Astrology mode");
    keys.forEach(function (key) {
      var item = document.createElement(key === auth.currentMode ? "span" : "a");
      item.textContent = names[key];
      item.className = "mode-option" + (key === auth.currentMode ? " active" : "");
      if (key === auth.currentMode) item.setAttribute("aria-current", "true");
      else {
        item.href = auth.modes[key];
        item.title = "Switch to " + names[key] + " astrology";
        item.addEventListener("click", function (event) {
          event.preventDefault();
          location.href = auth.modeUrl(key);
        });
      }
      group.append(item);
    });
    if (host.classList.contains("topbar")) host.append(group);
    else host.prepend(group);
  }
  function addLogoutButton() {
    var host =
      document.querySelector(".top-actions") ||
      document.querySelector(".topbar");
    if (!host) return;
    addModeSwitch(host);
    if (!auth.token || document.getElementById("drishtiLogout")) return;
    var wrap = document.createElement("div");
    wrap.className = "auth-chip";
    var who = document.createElement("span");
    who.className = "auth-chip-name";
    who.id = "drishtiAccountName";
    who.textContent = displayName();
    who.title = (auth.user && auth.user.email) || "";
    var button = document.createElement("button");
    button.type = "button";
    button.id = "drishtiLogout";
    button.className = "logout-button";
    button.textContent = "Log out";
    button.addEventListener("click", function () {
      button.disabled = true;
      button.textContent = "Logging out…";
      auth.logout();
    });
    wrap.append(who, button);
    if (host.classList.contains("topbar")) host.append(wrap);
    else host.prepend(wrap);
  }

  auth.ready = fetch(apiBase + "/api/client-config", { cache: "no-store" })
    .then(function (response) {
      return response.ok ? response.json() : {};
    })
    .catch(function () {
      return {};
    })
    .then(function (config) {
      if (!auth.loginUrl && config.loginUrl) auth.loginUrl = config.loginUrl;
      if (config.modes)
        Object.keys(config.modes).forEach(function (key) {
          if (!auth.modes[key] && config.modes[key]) auth.modes[key] = config.modes[key];
        });
      var slot =
        document.querySelector(".top-actions") || document.querySelector(".topbar");
      if (slot) addModeSwitch(slot);
      auth.accountsEnabled = Boolean(config.accountsEnabled);
      var requireLogin = config.requireLogin === true;
      if (!auth.token) {
        if (requireLogin && auth.loginRedirect()) return auth;
        reveal();
        return auth;
      }
      return fetch(apiBase + "/api/me", {
        headers: { Authorization: "Bearer " + auth.token },
        cache: "no-store",
      })
        .then(function (response) {
          if (response.status === 401) {
            auth.expire();
            return auth;
          }
          return response
            .json()
            .catch(function () {
              return {};
            })
            .then(function (body) {
              if (body && body.user) {
                auth.user = {
                  id: body.user.id,
                  email: body.user.email,
                  name: body.user.name || "",
                };
                set(USER_KEY, JSON.stringify(auth.user));
                var label = document.getElementById("drishtiAccountName");
                if (label) label.textContent = displayName();
              }
              reveal();
              return auth;
            });
        })
        .catch(function () {
          reveal();
          return auth;
        });
    });

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", addLogoutButton);
  else addLogoutButton();
})();
