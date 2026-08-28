/* ============================================================================
   FINN OMINAL — measurement core.  Dependency-free. Load AFTER analytics-config.js.

   Responsibilities
     1. Load whichever of GTM / GA4 / Meta Pixel / Google Ads has an ID set.
     2. Capture the campaign that brought this visitor in, once per session.
     3. Expose one function, window.foTrack(name, params), that fans a single
        event out to dataLayer + GA4 + Meta + Google Ads with a shared event_id.
     4. Track outbound clicks to streaming platforms automatically.

   NAMING NOTE — READ THIS BEFORE COMPARING TO THE BRIEF
     The brief calls the key event "30_second_listen". GA4 rejects event names
     that begin with a digit, so the wire name is  listen_30s . Same event,
     legal name. Every downstream doc and dashboard uses listen_30s.
   ========================================================================== */
(function (w, d) {
  "use strict";

  var CFG = w.FO_ANALYTICS || {};
  var GA4    = (CFG.GA4_MEASUREMENT_ID || "").trim();
  var GTM    = (CFG.GTM_CONTAINER_ID   || "").trim();
  var PIXEL  = (CFG.META_PIXEL_ID      || "").trim();
  var ADS    = (CFG.GOOGLE_ADS_ID      || "").trim();
  var LABELS = CFG.GOOGLE_ADS_LABELS || {};
  var DEBUG  = !!CFG.DEBUG;

  /* When GTM is in play it owns GA4 and Meta; loading them here as well is the
     single most common cause of every event being counted twice. */
  var LOAD_GA4_DIRECT   = !!GA4   && !GTM;
  var LOAD_PIXEL_DIRECT = !!PIXEL && !GTM;
  var LOAD_ADS_DIRECT   = !!ADS   && !GTM;

  w.dataLayer = w.dataLayer || [];

  function log() {
    if (!DEBUG || !w.console) return;
    console.log.apply(console, ["%c[fo-track]", "color:#c9a227;font-weight:600"]
      .concat([].slice.call(arguments)));
  }

  /* ---------------------------------------------------------------- helpers */

  function loadScript(src) {
    var s = d.createElement("script");
    s.async = true;
    s.src = src;
    d.head.appendChild(s);
    return s;
  }

  function store(key, val) {
    try { w.sessionStorage.setItem(key, val); } catch (e) {}
  }
  function recall(key) {
    try { return w.sessionStorage.getItem(key); } catch (e) { return null; }
  }

  /* A short random id, shared by the browser-side GA4 and Meta copies of one
     event. If a server-side Conversions API is added later it sends the same
     id and Meta drops the duplicate instead of double-counting. */
  function newEventId() {
    return "fo_" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  }

  function deviceType() {
    var wpx = w.innerWidth || d.documentElement.clientWidth || 0;
    var touch = ("ontouchstart" in w) || (navigator.maxTouchPoints > 0);
    if (wpx < 768 && touch) return "mobile";
    if (wpx < 1024 && touch) return "tablet";
    return "desktop";
  }

  /* --------------------------------------------------- campaign attribution */

  var UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

  function captureCampaign() {
    var q = new URLSearchParams(w.location.search);
    var sawOne = UTM_KEYS.some(function (k) { return q.get(k); });

    if (sawOne) {
      UTM_KEYS.forEach(function (k) { store("fo_" + k, q.get(k) || ""); });
      /* Meta and Google append their own click ids; keep them for reconciling
         platform-reported numbers against site-reported numbers. */
      ["fbclid", "gclid", "ttclid"].forEach(function (k) {
        if (q.get(k)) store("fo_" + k, q.get(k));
      });
      store("fo_landing_page", w.location.pathname);
      store("fo_landing_ref", d.referrer || "(direct)");
    } else if (!recall("fo_utm_source") && !recall("fo_landing_page")) {
      /* Organic / direct session — record it so unattributed traffic stays
         separable from campaign traffic rather than looking like a gap. */
      store("fo_utm_source", "(none)");
      store("fo_utm_medium", d.referrer ? "referral" : "(none)");
      store("fo_landing_page", w.location.pathname);
      store("fo_landing_ref", d.referrer || "(direct)");
    }
  }
  captureCampaign();

  function campaignParams() {
    return {
      fo_source       : recall("fo_utm_source")   || "(none)",
      fo_medium       : recall("fo_utm_medium")   || "(none)",
      fo_campaign     : recall("fo_utm_campaign") || "(none)",
      fo_content      : recall("fo_utm_content")  || "(none)",
      fo_term         : recall("fo_utm_term")     || "(none)",
      fo_landing_page : recall("fo_landing_page") || w.location.pathname
    };
  }

  /* ------------------------------------------------------------- tag loading */

  if (GTM) {
    w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    loadScript("https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(GTM));
    log("GTM loaded", GTM, "- GA4 and Meta are expected to fire from inside GTM");
  }

  function gtagShim() { w.dataLayer.push(arguments); }
  w.gtag = w.gtag || gtagShim;

  if (LOAD_GA4_DIRECT || LOAD_ADS_DIRECT) {
    loadScript("https://www.googletagmanager.com/gtag/js?id=" +
      encodeURIComponent(GA4 || ADS));
    w.gtag("js", new Date());
    if (LOAD_GA4_DIRECT) {
      w.gtag("config", GA4, { send_page_view: true });
      log("GA4 loaded", GA4);
    }
    if (LOAD_ADS_DIRECT) {
      w.gtag("config", ADS);
      log("Google Ads tag loaded", ADS);
    }
  }

  if (LOAD_PIXEL_DIRECT) {
    /* Standard Meta bootstrap, reformatted. */
    (function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
      t = b.createElement(e); t.async = true; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    })(w, d, "script", "https://connect.facebook.net/en_US/fbevents.js");
    w.fbq("init", PIXEL);
    w.fbq("track", "PageView");
    log("Meta Pixel loaded", PIXEL);
  }

  /* ------------------------------------------------------------ the fan-out */

  /* Meta standard events we map onto. Everything else goes out as a custom
     event — honest naming beats forcing a music action into a retail event. */
  var META_STANDARD = {
    song_play: "ViewContent"
  };
  var META_CUSTOM = {
    listen_30s        : "Listen30",
    song_complete     : "SongComplete",
    second_song_play  : "SecondSong",
    spotify_click     : "StreamingClick",
    apple_music_click : "StreamingClick",
    youtube_click     : "StreamingClick"
  };

  var ADS_LABEL_FOR = {
    song_play        : LABELS.song_play,
    listen_30s       : LABELS.thirty_second_listen,
    song_complete    : LABELS.song_complete,
    second_song_play : LABELS.second_song_play
  };

  function track(name, params) {
    params = params || {};
    var eventId = newEventId();

    var payload = Object.assign(
      {
        event_id    : eventId,
        page_slug   : w.location.pathname,
        page_title  : d.title,
        device_type : deviceType()
      },
      campaignParams(),
      params
    );

    /* 1. dataLayer — always, so a GTM container can pick any of this up. */
    w.dataLayer.push(Object.assign({ event: name }, payload));

    /* 2. GA4 */
    if (LOAD_GA4_DIRECT) w.gtag("event", name, Object.assign({ send_to: GA4 }, payload));

    /* 3. Google Ads, only for events with a conversion label configured. */
    var label = ADS_LABEL_FOR[name];
    if (LOAD_ADS_DIRECT && label) {
      w.gtag("event", "conversion", {
        send_to: ADS + "/" + label,
        transaction_id: eventId
      });
    }

    /* 4. Meta */
    if (LOAD_PIXEL_DIRECT && w.fbq) {
      var metaParams = {
        content_name : params.song_title || d.title,
        content_type : "music",
        fo_event     : name
      };
      if (params.song_id) metaParams.content_ids = [params.song_id];

      if (META_STANDARD[name]) {
        w.fbq("track", META_STANDARD[name], metaParams, { eventID: eventId });
      } else if (META_CUSTOM[name]) {
        w.fbq("trackCustom", META_CUSTOM[name], metaParams, { eventID: eventId });
      }
    }

    log(name, payload);
    return eventId;
  }

  /* Some events must not be inflated by a visitor replaying a song or the
     player re-firing after a seek. Anything registered here fires at most
     once per key, per session. */
  var onceFired = {};
  function trackOnce(key, name, params) {
    if (onceFired[key]) return null;
    onceFired[key] = true;
    return track(name, params);
  }

  /* ------------------------------------------------- outbound platform links */

  var PLATFORMS = [
    { test: /(^|\.)spotify\.com$/,               event: "spotify_click",     platform: "spotify" },
    { test: /(^|\.)music\.apple\.com$/,          event: "apple_music_click", platform: "apple_music" },
    { test: /(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/,
                                                 event: "youtube_click",     platform: "youtube" },
    { test: /(^|\.)distrokid\.com$/,             event: "outbound_click",    platform: "distrokid" },
    { test: /(^|\.)linktr\.ee$/,                 event: "outbound_click",    platform: "linktree" },
    { test: /(^|\.)instagram\.com$/,             event: "outbound_click",    platform: "instagram" },
    { test: /(^|\.)tiktok\.com$/,                event: "outbound_click",    platform: "tiktok" },
    { test: /(^|\.)facebook\.com$/,              event: "outbound_click",    platform: "facebook" },
    { test: /(^|\.)x\.com$|(^|\.)twitter\.com$/, event: "outbound_click",    platform: "x" },
    { test: /(^|\.)threads\.(com|net)$/,         event: "outbound_click",    platform: "threads" },
    { test: /(^|\.)deezer\.com$|(^|\.)tidal\.com$|(^|\.)amazon\.[a-z.]+$|(^|\.)pandora\.com$|(^|\.)audiomack\.com$|(^|\.)soundcloud\.com$/,
                                                 event: "outbound_click",    platform: "other_dsp" }
  ];

  function classify(host) {
    for (var i = 0; i < PLATFORMS.length; i++) {
      if (PLATFORMS[i].test.test(host)) return PLATFORMS[i];
    }
    return null;
  }

  /* Delegated so links added to the page later are covered too.
     'auxclick' catches middle-click "open in new tab". */
  function onLinkActivate(e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    if (e.type === "auxclick" && e.button !== 1) return;

    var url;
    try { url = new URL(a.href, w.location.href); } catch (err) { return; }
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    if (url.hostname === w.location.hostname) return;

    var hit = classify(url.hostname);
    track(hit ? hit.event : "outbound_click", {
      platform    : hit ? hit.platform : "other",
      link_url    : url.href,
      link_domain : url.hostname,
      link_text   : (a.textContent || "").trim().slice(0, 100),
      song_title  : a.getAttribute("data-song-title") || w.FO_PAGE_SONG    || undefined,
      song_id     : a.getAttribute("data-song-id")    || w.FO_PAGE_SONG_ID || undefined
    });
  }

  d.addEventListener("click", onLinkActivate, true);
  d.addEventListener("auxclick", onLinkActivate, true);

  /* ------------------------------------------------------------------ export */

  w.foTrack     = track;
  w.foTrackOnce = trackOnce;
  w.foTrackInfo = {
    ga4: GA4 || null, gtm: GTM || null, pixel: PIXEL || null, ads: ADS || null,
    direct: { ga4: LOAD_GA4_DIRECT, pixel: LOAD_PIXEL_DIRECT, ads: LOAD_ADS_DIRECT },
    campaign: campaignParams, device: deviceType,
    configured: !!(GA4 || GTM || PIXEL || ADS)
  };

  log("ready", w.foTrackInfo);
})(window, document);
