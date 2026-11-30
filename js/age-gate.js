/* ============================================================================
   FINN OMINAL — 18+ AGE GATE (Uncut section)
   Asks "Are you 18 or older?" before anything in the section is shown.
   - The section's content lives in <template id="uncut-content"> and is only
     put on the page after "Yes", so no video starts loading before that.
   - "Yes" is remembered on this device for 30 days (localStorage).
   - "No" never shows the content and offers a way back to the main site.
   This is a self-declaration gate, not identity verification.
   ========================================================================== */
(function () {
  "use strict";
  var KEY = "fo_age_ok", DAYS = 30;
  var gate = document.getElementById("age-gate");
  var slot = document.getElementById("uncut-slot");
  var tpl  = document.getElementById("uncut-content");
  if (!gate || !slot || !tpl) return;

  function remembered() {
    try {
      var t = parseInt(localStorage.getItem(KEY), 10);
      return t && (Date.now() - t) < DAYS * 864e5;
    } catch (e) { return false; }
  }
  function remember() { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} }
  function forget()   { try { localStorage.removeItem(KEY); } catch (e) {} }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function renderVideos(root) {
    var list = [], grid = root.querySelector("[data-uncut-grid]");
    if (!grid) return;
    try { list = JSON.parse(document.getElementById("uncut-videos").textContent) || []; } catch (e) {}
    if (!list.length) {
      grid.innerHTML = '<div class="uncut-empty"><p class="eyebrow">Coming soon</p>' +
        '<p>The first uncut videos land here soon. Check back.</p></div>';
      return;
    }
    grid.innerHTML = list.map(function (v) {
      var media;
      if (v.embed) {
        media = '<iframe src="' + esc(v.embed) + '" title="' + esc(v.title) + '" loading="lazy" ' +
                'allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>';
      } else {
        media = '<video controls playsinline preload="none"' +
                (v.poster ? ' poster="' + esc(v.poster) + '"' : "") + '>' +
                '<source src="' + esc(v.src) + '" type="video/mp4"></video>';
      }
      return '<article class="uncut-card">' +
               '<div class="uncut-media">' + media + '</div>' +
               '<div class="uncut-meta">' +
                 '<span class="uncut-tag">' + esc(v.label || "Uncut") + '</span>' +
                 '<h3>' + esc(v.title) + '</h3>' +
                 (v.note ? '<p>' + esc(v.note) + '</p>' : "") +
               '</div>' +
             '</article>';
    }).join("");
  }

  function open() {
    slot.appendChild(tpl.content.cloneNode(true));
    renderVideos(slot);
    gate.hidden = true;
    document.documentElement.classList.remove("gate-open");
    var leave = document.querySelector("[data-age-reset]");
    if (leave) leave.addEventListener("click", function () { forget(); });
    var h = slot.querySelector("h1");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }

  function deny() {
    gate.querySelector(".gate-ask").hidden = true;
    var no = gate.querySelector(".gate-no");
    no.hidden = false;
    var back = no.querySelector("a");
    if (back) back.focus();
  }

  if (remembered()) { open(); return; }

  document.documentElement.classList.add("gate-open");
  gate.hidden = false;
  var yes = gate.querySelector("[data-age='yes']");
  var nope = gate.querySelector("[data-age='no']");
  yes.addEventListener("click", function () { remember(); open(); });
  nope.addEventListener("click", deny);
  yes.focus();

  /* keep keyboard focus inside the dialog while it is open */
  gate.addEventListener("keydown", function (e) {
    if (e.key !== "Tab") return;
    var f = [].slice.call(gate.querySelectorAll("button:not([hidden]), a[href]"))
              .filter(function (el) { return el.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
})();
