/* Featured-track autoplay via Spotify's official Embed IFrame API.
   Browsers block audio-with-sound on load, so this starts the track on the
   visitor's FIRST interaction (tap / click / key) — the closest compliant
   thing to "plays on load". A floating control appears once it's actually
   playing so the visitor can pause. Fires once; a manual pause sticks. */
(function () {
  "use strict";

  var el = document.querySelector(".spotify-autoplay");
  if (!el) return;

  var uri = el.getAttribute("data-uri");
  var height = parseInt(el.getAttribute("data-height"), 10) || 152;
  var controller = null;
  var started = false;
  var isPaused = true;
  var everPlayed = false;
  var btn = null;
  var GESTURES = ["pointerdown", "keydown", "touchstart"];

  // Spotify calls this once its IFrame API script has loaded.
  window.onSpotifyIframeApiReady = function (IFrameAPI) {
    IFrameAPI.createController(
      el,
      { uri: uri, width: "100%", height: height },
      function (ctrl) {
        controller = ctrl;
        // name the player for screen readers (Spotify's frame has no title)
        try {
          var fr = ctrl.iframeElement || document.querySelector('iframe[src*="open.spotify.com/embed/track"]');
          if (fr && !fr.title) fr.title = (el.getAttribute("data-song-title") || "Finn Ominal") + " — Spotify player";
        } catch (err) {}
        ctrl.addListener("playback_update", function (e) {
          isPaused = e.data.isPaused;
          if (!isPaused) everPlayed = true;
          if (everPlayed) ensureControl();
          updateControl();
          measure(e.data);
        });
      }
    );
  };

  function tryStart() {
    if (started || !controller) return;
    started = true;
    try { controller.play(); } catch (err) { /* blocked — player still tappable */ }
    GESTURES.forEach(function (t) { document.removeEventListener(t, tryStart, true); });
  }
  GESTURES.forEach(function (t) { document.addEventListener(t, tryStart, true); });

  function ensureControl() {
    if (btn) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "music-toggle";
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (controller) controller.togglePlay();
    });
    document.body.appendChild(btn);
    updateControl();
  }

  function updateControl() {
    if (!btn) return;
    btn.innerHTML = isPaused
      ? '<span class="mt-ico" aria-hidden="true">▶</span> Play'
      : '<span class="mt-ico" aria-hidden="true">❚❚</span> Pause';
    btn.setAttribute("aria-label", isPaused ? "Play All Kind" : "Pause All Kind");
  }

  /* ==========================================================================
     MEASUREMENT — diagnostic only, deliberately NOT the campaign KPI.

     Two things make this embed unfit for "cost per 30-second listener":

       1. This script starts playback itself on the visitor's first gesture.
          Nothing here can tell that apart from the visitor pressing play
          inside Spotify's iframe, because clicks inside a cross-origin frame
          are invisible to us. So a "play" here is not evidence of intent.
       2. A visitor who is not signed in to Spotify hears a 30-second preview,
          not the track. "Listened 30s" and "finished it" become the same
          event for them and different events for everyone else.

     Every event below is therefore prefixed embed_ and must never be summed
     with the song_play / listen_30s numbers coming from the native player on
     /allkind/. Send paid traffic to /allkind/.
     ========================================================================== */

  var TITLE = el.getAttribute("data-song-title") || "All Kind";
  var SONG_ID = el.getAttribute("data-song-id") || "all-kind";
  var heard = 0;          /* seconds of preview/track actually played */
  var lastPos = 0;
  var sentStart = false;
  var sent30 = false;

  function measure(data) {
    if (!window.foTrack || !data) return;

    var pos = (data.position || 0) / 1000;
    var dur = (data.duration || 0) / 1000;

    if (!data.isPaused) {
      var delta = pos - lastPos;
      /* playback_update arrives roughly every second; anything bigger is a
         seek or a stall, not audio anyone heard. */
      if (delta > 0 && delta <= 2) heard += delta;
    }
    lastPos = pos;

    var params = {
      song_id          : SONG_ID,
      song_title       : TITLE,
      listen_seconds   : Math.round(heard),
      playback_seconds : Math.round(pos),
      duration_seconds : Math.round(dur),
      player           : "spotify_embed",
      started_by       : started ? "site_autostart" : "visitor",
      kpi_eligible     : false
    };

    if (!sentStart && !data.isPaused) {
      sentStart = true;
      /* Named song_autoplay when this script started it, so it can never be
         confused with a deliberate play in any report. */
      window.foTrack(started ? "song_autoplay" : "embed_playback_start", params);
    }
    if (!sent30 && heard >= 30) {
      sent30 = true;
      window.foTrack("embed_listen_30s", params);
    }
  }
})();
