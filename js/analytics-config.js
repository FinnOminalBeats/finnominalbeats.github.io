/* ============================================================================
   FINN OMINAL — ADVERTISING & MEASUREMENT CONFIG
   ----------------------------------------------------------------------------
   This is the ONLY file you edit to turn tracking on. Paste the IDs you get
   from each platform between the quotes, save, redeploy. Nothing else changes.

   Every ID is optional. A blank ID means that platform is simply not loaded —
   the site and the audio player keep working exactly the same either way.

   WHERE EACH ID COMES FROM
   ------------------------
   GA4_MEASUREMENT_ID   analytics.google.com -> Admin -> Data streams -> your
                        web stream. Looks like  G-XXXXXXXXXX
   GTM_CONTAINER_ID     tagmanager.google.com -> your container, top right.
                        Looks like  GTM-XXXXXXX
                        LEAVE BLANK unless you actually build tags in GTM.
                        If it is set, GA4 and Meta are expected to be fired
                        FROM GTM and are not loaded directly here (see below).
   META_PIXEL_ID        business.facebook.com -> Events Manager -> Data sources.
                        A 15-16 digit number.
   GOOGLE_ADS_ID        ads.google.com -> Tools -> Conversions -> Google tag.
                        Looks like  AW-000000000
   GOOGLE_ADS_LABELS    ads.google.com -> Tools -> Conversions -> the conversion
                        action -> "Tag setup" -> "Use Google Tag Manager", which
                        shows the Conversion Label. Looks like  AbC-D_efGhIjKl
                        Only needed if you fire Google Ads conversions directly
                        rather than importing them from GA4. Importing from GA4
                        is the recommended route — leave these blank for that.
   ========================================================================== */

window.FO_ANALYTICS = {

  /* ---- Google ---- */
  GA4_MEASUREMENT_ID : "",          // e.g. "G-ABC1234XYZ"
  GTM_CONTAINER_ID   : "",          // e.g. "GTM-ABC1234"   (optional)
  GOOGLE_ADS_ID      : "",          // e.g. "AW-123456789"  (optional)

  GOOGLE_ADS_LABELS  : {            // optional — only if firing Ads directly
    song_play          : "",
    thirty_second_listen : "",
    song_complete      : "",
    second_song_play   : ""
  },

  /* ---- Meta ---- */
  META_PIXEL_ID      : "",          // e.g. "1234567890123456"

  /* ---- Behaviour ---- */

  // Seconds of ACTUAL audible playback that count as a meaningful listen.
  // This is the denominator of the primary KPI. Do not change it mid-campaign
  // or the numbers before and after stop being comparable.
  LISTEN_THRESHOLD_SECONDS : 30,

  // Fraction of the track that counts as "completed".
  COMPLETE_THRESHOLD : 0.95,

  // Log every tracked event to the browser console. Turn ON while you are
  // testing with GA4 DebugView / Meta Test Events, OFF before you spend money.
  DEBUG : false
};
