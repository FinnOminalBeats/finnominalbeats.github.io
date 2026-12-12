/* ============================================================================
   FINN OMINAL — SPLASH
   Full-screen intro shown once per browser session on the home page.
   - Silent looping montage (16:9, or 9:16 on portrait screens); poster only
     when the visitor prefers reduced motion or the video can't play.
   - "New" card = the TOP entry of /releases.json, so it updates itself
     whenever a release is added there.
   - "Album" card = Between War & Peace, Vol. 1: Duality (fixed, links to /duality/).
   - Skipped when: already seen this session, the URL has a #section or
     ?nosplash, or the visitor came from another page of this site.
   - ENTER / Esc / Enter key dismisses. No sound, no auto-redirect.
   ========================================================================== */
(function () {
  "use strict";
  var KEY = "fo_splash_seen";
  var root = document.documentElement;
  function done() { root.classList.remove("splash-pending"); }
  if (!root.classList.contains("splash-pending")) return;
  window.FO_SPLASH = true;

  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var portrait = window.matchMedia && matchMedia("(orientation: portrait)").matches;
  var tag = portrait ? "9x16" : "16x9";

  function el(name, attrs, kids) {
    var n = document.createElement(name);
    for (var k in attrs || {}) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "class") n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  var enter = el("button", { type: "button", class: "btn btn-gold", text: "Enter" });
  var listen = el("a", { class: "btn btn-ghost", href: "#singles", text: "Listen now" });
  var newSlot = el("div", { class: "fo-new-slot" });
  var bar = el("div", { class: "fo-bar", "aria-hidden": "true" });
  var poster = el("img", { class: "fo-poster", src: "assets/splash/splash-poster-" + tag + ".jpg", alt: "", "aria-hidden": "true" });

  var media = [poster];
  var video = null;
  if (!reduce) {
    video = el("video", { muted: "", playsinline: "", loop: "", autoplay: "", preload: "auto",
                          poster: "assets/splash/splash-poster-" + tag + ".jpg", "aria-hidden": "true" });
    video.muted = true;
    video.appendChild(el("source", { src: "assets/splash/splash-" + tag + ".mp4", type: "video/mp4" }));
    media.push(video);
  }

  var box = el("div", { class: "fo-splash", role: "dialog", "aria-modal": "true", "aria-label": "Welcome to Finn Ominal" }, media.concat([
    el("div", { class: "fo-scrim", "aria-hidden": "true" }),
    el("div", { class: "fo-inner" }, [
      el("img", { class: "fo-logo", src: "assets/logo-lockup.webp", alt: "Finn Ominal" }),
      el("p", { class: "fo-tag", text: "Dancehall from Brooklyn" }),
      newSlot,
      el("div", { class: "fo-actions" }, [enter, listen]),
      el("p", { class: "fo-hint", text: "Explicit content. Videos, music and more inside." })
    ]),
    bar
  ]));

  function mount() {
    document.body.appendChild(box);   // html.splash-pending stays on: it keeps the page from scrolling under the splash
    setTimeout(function () { try { enter.focus({ preventScroll: true }); } catch (e) {} }, 50);
    if (video) {
      var p = video.play();
      var onPlay = function () { video.classList.add("is-playing"); };
      video.addEventListener("playing", onPlay);
      if (p && p.catch) p.catch(function () { poster.classList.add("is-shown"); });
      video.addEventListener("error", function () { poster.classList.add("is-shown"); }, true);
      video.addEventListener("timeupdate", function () {
        if (video.duration) bar.style.width = (video.currentTime / video.duration * 100).toFixed(2) + "%";
      });
    } else {
      poster.classList.add("is-shown");
    }
    addAlbum();
    loadLatest();
  }

  function addAlbum() {
    var card = el("a", { class: "fo-new fo-album", href: "duality/" }, [
      el("img", { src: "assets/album-cover-640.jpg", alt: "Between War & Peace, Vol. 1: Duality cover" }),
      el("span", {}, [
        el("span", { class: "fo-new-k", text: "The debut album" }),
        el("span", { class: "fo-new-t", text: "Between War & Peace" }),
        el("span", { class: "fo-new-s", text: "Vol. 1 \u00b7 Duality \u00b7 Out now" })
      ])
    ]);
    card.addEventListener("click", function () { try { sessionStorage.setItem(KEY, "1"); } catch (e) {} });
    newSlot.appendChild(card);
  }

  function loadLatest() {
    if (!window.fetch) return;
    fetch("releases.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) {
      var r = d && d.releases && d.releases[0];
      if (!r || !r.title) return;
      var cover = r.cover ? "assets/" + r.cover.replace("-1200.", "-640.") : null;
      var link = (r.links && (r.links.all || r.links.spotify)) || "#singles";
      var card = el("a", { class: "fo-new", href: link, target: link.charAt(0) === "#" ? "_self" : "_blank", rel: "noopener" }, [
        cover ? el("img", { src: cover, alt: r.title + " cover" }) : null,
        el("span", {}, [
          el("span", { class: "fo-new-k", text: "New single" }),
          el("span", { class: "fo-new-t", text: r.title }),
          el("span", { class: "fo-new-s", text: (r.blurb || "Out now") + (r.explicit ? " · Explicit" : "") })
        ])
      ]);
      newSlot.insertBefore(card, newSlot.firstChild);
      listen.textContent = "Listen to " + r.title;
      listen.setAttribute("href", link);
      if (link.charAt(0) !== "#") { listen.setAttribute("target", "_blank"); listen.setAttribute("rel", "noopener"); }
    }).catch(function () {});
  }

  function leave() {
    try { sessionStorage.setItem(KEY, "1"); } catch (e) {}
    box.classList.add("is-leaving");
    document.removeEventListener("keydown", onKey);
    setTimeout(function () {
      if (video) { try { video.pause(); } catch (e) {} }
      if (box.parentNode) box.parentNode.removeChild(box);
      done();
    }, 720);
  }
  function onKey(e) {
    if (e.key === "Escape" || (e.key === "Enter" && document.activeElement === document.body)) { e.preventDefault(); leave(); }
  }
  enter.addEventListener("click", leave);
  listen.addEventListener("click", function () { if (listen.getAttribute("href").charAt(0) === "#") leave(); else try { sessionStorage.setItem(KEY, "1"); } catch (e) {} });
  document.addEventListener("keydown", onKey);

  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
