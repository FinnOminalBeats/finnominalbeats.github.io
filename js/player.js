/* ============================================================================
   FINN OMINAL — self-hosted audio player + honest listening measurement.
   Dependency-free. Load AFTER track.js.

   WHY THIS EXISTS
     The campaign KPI is "cost per 30-second website listener". A Spotify embed
     cannot answer that: a visitor who is not logged in to Spotify only ever
     gets a 30-second preview, so "listened 30s" and "finished the track" become
     the same event, and they mean different things for different visitors.
     A self-hosted <audio> element gives one definition of listening for
     everybody, measured in seconds of audio that actually left the speaker.

   WHAT COUNTS
     song_play        a play that a human started. Never autoplay, never a
                      resume after a seek, never a page load.
     listen_30s       30 seconds of ACTUAL playback accumulated for that song.
                      Time on the page does not count. Paused time does not
                      count. Skipping forward does not count.
     song_complete    reached 95% of the track.
     second_song_play a song_play for a DIFFERENT song, later in the session.

   MARKUP
     <div class="fo-player"
          data-song-id="all-kind"
          data-song-title="All Kind"
          data-src="/audio/all-kind.mp3"
          data-artwork="/assets/allkind-cover-640.jpg"
          data-duration="235"></div>
   ========================================================================== */
(function (w, d) {
  "use strict";

  var CFG = w.FO_ANALYTICS || {};
  var LISTEN_TARGET   = Number(CFG.LISTEN_THRESHOLD_SECONDS) || 30;
  var COMPLETE_AT     = Number(CFG.COMPLETE_THRESHOLD) || 0.95;
  var DEEP_TARGET     = LISTEN_TARGET * 2;   /* a second, deeper milestone */

  /* A timeupdate delta larger than this is a seek or a throttled tab catching
     up, not audio the visitor heard. timeupdate fires ~4x/sec, so 1.5s is
     generous headroom while still rejecting any real jump. */
  var MAX_CREDITED_DELTA = 1.5;

  var track = w.foTrack || function () {};
  var nowPlaying = null;      /* the one player allowed to be audible */

  /* -------------------------------------------------- cross-page song memory */
  /* Kept in sessionStorage so "second song" still works when the visitor plays
     one track on /allkind and the next on /all-kind. */

  function playedSongs() {
    try { return JSON.parse(w.sessionStorage.getItem("fo_played_songs") || "[]"); }
    catch (e) { return []; }
  }
  function rememberSong(id) {
    var list = playedSongs();
    if (list.indexOf(id) === -1) {
      list.push(id);
      try { w.sessionStorage.setItem("fo_played_songs", JSON.stringify(list)); } catch (e) {}
    }
    return list.length;
  }
  function firedFlag(key) {
    try { return w.sessionStorage.getItem("fo_fired_" + key) === "1"; } catch (e) { return false; }
  }
  function setFired(key) {
    try { w.sessionStorage.setItem("fo_fired_" + key, "1"); } catch (e) {}
  }

  /* ------------------------------------------------------------------ utils */

  function mmss(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function el(tag, cls, attrs) {
    var n = d.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  /* ============================================================== the player */

  function Player(root) {
    var songId    = root.getAttribute("data-song-id")    || "unknown";
    var songTitle = root.getAttribute("data-song-title") || songId;
    var src       = root.getAttribute("data-src");
    var artwork   = root.getAttribute("data-artwork");
    var declared  = Number(root.getAttribute("data-duration")) || 0;

    if (!src) return;

    /* ---- state ---- */
    var listened      = 0;      /* seconds of audio actually heard */
    var lastTime      = 0;
    var userInitiated = false;  /* set only inside a real click/key handler */
    var hasPlayed     = false;

    /* ---- audio ---- */
    /* preload="none" so a visitor arriving over cellular does not pay for a
       3.7 MB download before deciding to listen. Metadata is fetched the
       moment they press play. */
    var audio = new Audio();
    audio.preload = "none";
    audio.src = src;
    audio.setAttribute("playsinline", "");
    audio.setAttribute("aria-hidden", "true");

    /* ---- DOM ---- */
    var art     = artwork ? el("img", "fop-art", { src: artwork, alt: "", width: "88", height: "88", loading: "lazy" }) : null;
    var playBtn = el("button", "fop-play", { type: "button", "aria-label": "Play " + songTitle });
    var title   = el("div", "fop-title");
    var meta    = el("div", "fop-meta");
    var bar     = el("div", "fop-bar", { role: "slider", tabindex: "0",
                     "aria-label": "Seek within " + songTitle,
                     "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" });
    var fill    = el("div", "fop-fill");
    var cur     = el("span", "fop-cur");
    var dur     = el("span", "fop-dur");
    var status  = el("p", "fop-status", { role: "status", "aria-live": "polite" });

    title.textContent = songTitle;
    cur.textContent = "0:00";
    dur.textContent = declared ? mmss(declared) : "--:--";
    playBtn.innerHTML = '<span class="fop-ico fop-ico-play" aria-hidden="true"></span>';

    bar.appendChild(fill);
    meta.appendChild(cur);
    meta.appendChild(el("span", "fop-sep")).textContent = "/";
    meta.appendChild(dur);

    var body = el("div", "fop-body");
    body.appendChild(title);
    body.appendChild(bar);
    body.appendChild(meta);

    root.classList.add("fop");
    if (art) root.appendChild(art);
    root.appendChild(playBtn);
    root.appendChild(body);
    root.appendChild(status);

    /* ---- measurement ---------------------------------------------------- */

    function baseParams(extra) {
      var p = {
        song_id          : songId,
        song_title       : songTitle,
        listen_seconds   : Math.round(listened),
        playback_seconds : Math.round(audio.currentTime || 0),
        duration_seconds : Math.round(audio.duration || declared || 0),
        player           : "native_html5"
      };
      var total = audio.duration || declared || 0;
      p.percent_played = total ? Math.round((audio.currentTime / total) * 100) : 0;
      if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
      return p;
    }

    function creditListening() {
      var t = audio.currentTime;
      var delta = t - lastTime;
      lastTime = t;
      if (delta <= 0 || delta > MAX_CREDITED_DELTA) return;   /* seek or stall */
      listened += delta;

      if (listened >= LISTEN_TARGET && !firedFlag("listen30_" + songId)) {
        setFired("listen30_" + songId);
        track("listen_30s", baseParams({ threshold_seconds: LISTEN_TARGET }));
      }
      if (listened >= DEEP_TARGET && !firedFlag("listen60_" + songId)) {
        setFired("listen60_" + songId);
        track("listen_" + DEEP_TARGET + "s", baseParams({ threshold_seconds: DEEP_TARGET }));
      }

      var total = audio.duration || declared || 0;
      if (total && t / total >= COMPLETE_AT && !firedFlag("complete_" + songId)) {
        setFired("complete_" + songId);
        track("song_complete", baseParams());
      }
    }

    /* ---- events --------------------------------------------------------- */

    audio.addEventListener("loadedmetadata", function () {
      dur.textContent = mmss(audio.duration);
      bar.setAttribute("aria-valuetext", "0:00 of " + mmss(audio.duration));
    });

    audio.addEventListener("play", function () {
      if (nowPlaying && nowPlaying !== api) nowPlaying.pause();
      nowPlaying = api;

      root.classList.add("is-playing");
      playBtn.innerHTML = '<span class="fop-ico fop-ico-pause" aria-hidden="true"></span>';
      playBtn.setAttribute("aria-label", "Pause " + songTitle);
      lastTime = audio.currentTime;

      if (!hasPlayed) {
        hasPlayed = true;

        /* The brief's hard rule: a play the visitor did not start is not a
           song_play. It is recorded under a different name so it can never be
           mistaken for one in a report. */
        if (!userInitiated) {
          track("song_autoplay", baseParams());
          return;
        }

        track("song_play", baseParams());

        var distinct = rememberSong(songId);
        if (distinct >= 2 && !firedFlag("second_song")) {
          setFired("second_song");
          track("second_song_play", baseParams({ distinct_songs_played: distinct }));
        }
      }
      userInitiated = false;
    });

    audio.addEventListener("pause", function () {
      root.classList.remove("is-playing");
      playBtn.innerHTML = '<span class="fop-ico fop-ico-play" aria-hidden="true"></span>';
      playBtn.setAttribute("aria-label", "Play " + songTitle);
    });

    audio.addEventListener("timeupdate", function () {
      creditListening();
      var total = audio.duration || declared || 0;
      var pct = total ? (audio.currentTime / total) * 100 : 0;
      fill.style.width = pct + "%";
      cur.textContent = mmss(audio.currentTime);
      bar.setAttribute("aria-valuenow", String(Math.round(pct)));
      bar.setAttribute("aria-valuetext", mmss(audio.currentTime) + " of " + mmss(total));
    });

    /* A seek must not be credited as listening — reset the reference point so
       the next delta is measured from where playback actually resumes. */
    audio.addEventListener("seeking", function () { lastTime = audio.currentTime; });
    audio.addEventListener("seeked",  function () { lastTime = audio.currentTime; });

    audio.addEventListener("ended", function () {
      if (!firedFlag("complete_" + songId)) {
        setFired("complete_" + songId);
        track("song_complete", baseParams({ percent_played: 100 }));
      }
      root.classList.remove("is-playing");
      playBtn.innerHTML = '<span class="fop-ico fop-ico-play" aria-hidden="true"></span>';
      status.textContent = "Finished — try another track below.";
      root.dispatchEvent(new CustomEvent("fo:ended", { bubbles: true, detail: { songId: songId } }));
    });

    audio.addEventListener("error", function () {
      status.textContent = "Audio could not load. Use the streaming links below.";
      root.classList.add("is-error");
      track("song_error", baseParams({ error_code: (audio.error && audio.error.code) || 0 }));
    });

    /* ---- controls ------------------------------------------------------- */

    function toggle() {
      if (audio.paused) {
        userInitiated = true;                 /* we are inside a real gesture */
        var p = audio.play();
        if (p && p.catch) p.catch(function () {
          userInitiated = false;
          status.textContent = "Tap play again to start the track.";
        });
      } else {
        audio.pause();
      }
    }

    playBtn.addEventListener("click", toggle);

    function seekFromPointer(clientX) {
      var r = bar.getBoundingClientRect();
      var ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      var total = audio.duration || declared || 0;
      if (total) audio.currentTime = ratio * total;
    }
    bar.addEventListener("click", function (e) { seekFromPointer(e.clientX); });
    bar.addEventListener("keydown", function (e) {
      var total = audio.duration || declared || 0;
      if (!total) return;
      if (e.key === "ArrowRight") { audio.currentTime = Math.min(total, audio.currentTime + 5); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { audio.currentTime = Math.max(0, audio.currentTime - 5); e.preventDefault(); }
      else if (e.key === " " || e.key === "Enter") { toggle(); e.preventDefault(); }
    });

    var api = {
      songId: songId,
      pause: function () { audio.pause(); },
      play: function (fromGesture) { userInitiated = !!fromGesture; return audio.play(); },
      seek: function (sec) { audio.currentTime = sec; },
      listened: function () { return listened; },
      audio: audio,
      element: root
    };
    root.foPlayer = api;

    /* ---- leaving the page ---------------------------------------------- */
    /* Partial listens are the majority of listens. Without this, a visitor who
       hears 22 seconds and leaves is indistinguishable from one who heard none. */
    w.addEventListener("pagehide", function () {
      if (hasPlayed && listened > 0) {
        track("song_listen_summary", baseParams({ completed: firedFlag("complete_" + songId) }));
      }
    });

    return api;
  }

  /* ------------------------------------------------------------------- boot */

  function init() {
    var roots = d.querySelectorAll(".fo-player");
    for (var i = 0; i < roots.length; i++) {
      if (!roots[i].foPlayer) Player(roots[i]);
    }
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", init);
  else init();

  w.foPlayers = { init: init, current: function () { return nowPlaying; } };
})(window, document);
