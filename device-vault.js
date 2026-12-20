/* Chats made without login stay in this browser. So that Vedic and Western can show one list on this computer,
   each site stores only an encrypted summary of its chats (title, detail, date) on the Vedic server.
   The key is made here, kept in this browser, and passed to the sister site only through the mode-switch link
   (URL fragment, never sent to a server). The server sees ciphertext and a hash of the key, nothing else. */
(function (root) {
  "use strict";
  var KEY = "drishtiDeviceKey", VEDIC = "https://drishti-2oe9.onrender.com";
  var api = location.hostname === "drishti-western.onrender.com" ? VEDIC : ""; // the Vedic server keeps the vault
  var cs = root.crypto && root.crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  var keyP = null, pushed = Object.create(null);
  function b64(buf) { var s = "", a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function unb64(t) { t = String(t).replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; var s = atob(t), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function hex(buf) { return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }
  function secret() {
    var k = ""; try { k = localStorage.getItem(KEY) || ""; } catch (e) {}
    if (!/^[A-Za-z0-9_-]{43}$/.test(k)) { var r = new Uint8Array(32); root.crypto.getRandomValues(r); k = b64(r); try { localStorage.setItem(KEY, k); } catch (e) {} }
    return k;
  }
  function keys() {
    if (!keyP) keyP = (async function () {
      var k = secret();
      var vid = hex(await cs.digest("SHA-256", enc.encode("drishti-vault-id:" + k)));
      var raw = await cs.digest("SHA-256", enc.encode("drishti-vault-enc:" + k));
      return { vid: vid, aes: await cs.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]) };
    })();
    return keyP;
  }
  /* Called with the key from a mode-switch link. A different key means this browser had its own list on this site:
     switch to the shared key and re-send this site's summaries under it, so both sites end up with one list. */
  function adopt(k) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(k || "")) return false;
    var mine = ""; try { mine = localStorage.getItem(KEY) || ""; } catch (e) {}
    if (mine === k) return false;
    try { localStorage.setItem(KEY, k); } catch (e) { return false; }
    keyP = null; pushed = Object.create(null);
    if (mine) { var old = mine; (async function () { try { var vid = hex(await cs.digest("SHA-256", enc.encode("drishti-vault-id:" + old))); await fetch(api + "/api/vault/" + vid, { method: "DELETE" }); } catch (e) {} })(); }
    return true;
  }
  async function put(mode, id, summary) {
    if (!cs || !id) return;
    // A deleted flag asks the site that owns the chat to remove it from its browser storage too.
    var body = JSON.stringify(summary.deleted ? { x: 1, u: new Date().toISOString() } : { t: String(summary.title || "").slice(0, 160), d: String(summary.detail || "").slice(0, 200), u: summary.updatedAt || new Date().toISOString() });
    if (pushed[id] === body) return;
    var k = await keys(), iv = root.crypto.getRandomValues(new Uint8Array(12));
    var data = await cs.encrypt({ name: "AES-GCM", iv: iv }, k.aes, enc.encode(body));
    var r = await fetch(api + "/api/vault/" + k.vid + "/" + encodeURIComponent(id), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: mode, iv: b64(iv), data: b64(data) }) });
    if (r.ok) pushed[id] = body;
  }
  async function del(id) {
    if (!cs || !id) return; delete pushed[id];
    var k = await keys(); await fetch(api + "/api/vault/" + k.vid + "/" + encodeURIComponent(id), { method: "DELETE" });
  }
  async function list(mode) {
    if (!cs) return [];
    var k = await keys(), r = await fetch(api + "/api/vault/" + k.vid, { cache: "no-store" }), j = await r.json().catch(function () { return {}; });
    if (!r.ok || !j.ok) return [];
    var out = [];
    for (var i = 0; i < (j.items || []).length; i++) {
      var it = j.items[i]; if (mode && it.mode !== mode) continue;
      try { var o = JSON.parse(dec.decode(await cs.decrypt({ name: "AES-GCM", iv: unb64(it.iv) }, k.aes, unb64(it.data)))); out.push({ id: it.id, mode: it.mode, title: o.t, detail: o.d, updatedAt: o.u, deleted: !!o.x }); } catch (e) {}
    }
    return out;
  }
  async function clear() { if (!cs) return; var k = await keys(); pushed = Object.create(null); await fetch(api + "/api/vault/" + k.vid, { method: "DELETE" }); try { localStorage.removeItem(KEY); } catch (e) {} keyP = null; }
  root.DrishtiVault = { key: secret, adopt: adopt, put: put, del: del, list: list, clear: clear, ready: !!cs };
})(typeof window !== "undefined" ? window : globalThis);
