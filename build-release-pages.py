#!/usr/bin/env python
"""
Build the paid-traffic listening pages from releases.json.

    python build-release-pages.py            build everything that is missing
    python build-release-pages.py --force    re-encode audio and covers too
    python build-release-pages.py --check    verify only, write nothing

Writes:
    latest/index.html            always the newest release in releases.json
    listen/<slug>/index.html     one stable page per release, never changes song
    audio/<slug>.mp3             128 kbps, encoded from Masters_Delivery
    assets/<slug>-cover-760.webp
    assets/<slug>-thumb-176.webp

Needs ffmpeg and ffprobe on PATH. No other dependencies.

WHY TWO KINDS OF PAGE
    /latest/ is for anything evergreen — the bio link, an always-on ad, a QR
    code on a flyer. Its song changes every Friday and its visitor never has to
    be told a new URL.

    /listen/<slug>/ never changes. A campaign points here, so an ad running
    three weeks from now still lands on the song its creative is about, and the
    GA4 data for that page stays about one song forever.

    Point campaigns at /listen/<slug>/. Point everything evergreen at /latest/.
"""

import json, os, re, subprocess, sys, shutil

HERE     = os.path.dirname(os.path.abspath(__file__))
MASTERS  = os.path.abspath(os.path.join(
               HERE, "..", "..", "03_MUSIC", "FLS_Sessions", "Exported",
               "Singles", "Masters_Delivery"))
FORCE    = "--force" in sys.argv
CHECK    = "--check" in sys.argv

problems = []
def problem(msg):
    problems.append(msg)
    print("  !! " + msg)


# ----------------------------------------------------------------- shell utils

def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError((p.stderr or p.stdout).strip()[:400])
    return p.stdout.strip()


def probe_duration(path):
    return float(run(["ffprobe", "-v", "error", "-show_entries",
                      "format=duration", "-of", "csv=p=0", path]))


def need(path):
    return FORCE or not os.path.exists(path)


# ----------------------------------------------------------------- html helper

def esc(s):
    return (str(s).replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;"))


SPOTIFY_GLYPH = (
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 '
    '12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141'
    '-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 '
    '1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6'
    '-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 '
    '8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 '
    '15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg>'
)


def platform_buttons(rel):
    """Primary is whichever of spotify/apple/all exists first — a release that
    has not propagated to Spotify yet still gets a working primary button."""
    L = rel.get("links") or {}
    spec = [
        ("spotify", "Listen on Spotify", SPOTIFY_GLYPH),
        ("apple",   "Apple Music",       ""),
        ("youtube", "YouTube",           ""),
        ("all",     "All platforms",     ""),
    ]
    present = [(k, label, glyph) for k, label, glyph in spec if L.get(k)]
    if not present:
        problem("%s has no platform links at all" % rel["slug"])
        return ""

    out = []
    for i, (key, label, glyph) in enumerate(present):
        cls = "lp-plat lp-plat--primary" if i == 0 else "lp-plat"
        out.append(
            '      <li>\n'
            '        <a class="%s"\n'
            '           href="%s"\n'
            '           target="_blank" rel="noopener"\n'
            '           data-song-title="%s" data-song-id="%s">\n'
            '          %s%s\n'
            '        </a>\n'
            '      </li>' % (cls, esc(L[key]), esc(rel["title"]), esc(rel["slug"]),
                             glyph + "\n          " if glyph else "", esc(label))
        )
    return "\n".join(out)


PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>{title} — {artist} | Press Play</title>
<meta name="description" content="{title} by {artist} — press play and hear the full track right here, then find it on Spotify, Apple Music and YouTube.">

<!-- Paid-traffic landing page. It must never compete in search with the
     editorial page for this song, so it is noindex whenever one exists (and
     on /latest/). A song with no editorial page is indexable here. -->
<meta name="robots" content="{robots}">
<link rel="canonical" href="{canonical}">
<meta name="theme-color" content="#070604">

<meta property="og:type" content="music.song">
<meta property="og:site_name" content="{artist}">
<meta property="og:title" content="{title} — {artist}">
<meta property="og:description" content="Press play. {blurb_plain} from the masked Brooklyn storyteller.">
<meta property="og:url" content="{page_url}">
<meta property="og:image" content="{site}/assets/{cover_src}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@{handle}">
<meta name="twitter:image" content="{site}/assets/{cover_src}">

<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Jost:wght@300;400;500;600&display=swap" rel="stylesheet">

<link rel="preload" as="image" href="/assets/{cover_760}" fetchpriority="high">
<link rel="stylesheet" href="/css/style.css?v=5">
<link rel="stylesheet" href="/css/landing.css?v=1">
</head>
<body>

<main class="lp">
  <div class="lp-inner">

    <div class="lp-mark">
      <img src="/assets/logo-mark-96.png" alt="" width="34" height="34">
      <span>Official</span>
    </div>

    <p class="lp-artist">{artist}</p>
    <h1 class="lp-song">{title}</h1>
    <p class="lp-kicker">{blurb}</p>

    <div class="lp-art">
      <img src="/assets/{cover_760}"
           alt="{title} — single cover"
           width="760" height="760" fetchpriority="high" decoding="async">
    </div>

    <!-- No autoplay, ever: the KPI depends on a play meaning a human pressed play. -->
    <div class="fo-player"
         data-song-id="{slug}"
         data-song-title="{title}"
         data-src="/audio/{slug}.mp3"
         data-artwork="/assets/{thumb}"
         data-duration="{duration}"></div>

    <p class="lp-playhint">Press play — full track, right here</p>

    <p class="lp-divider">Another {artist} track</p>

    <div class="fo-player"
         data-song-id="{next_slug}"
         data-song-title="{next_title}"
         data-src="/audio/{next_slug}.mp3"
         data-artwork="/assets/{next_thumb}"
         data-duration="{next_duration}"></div>

    <p class="lp-divider">Save it where you listen</p>

    <ul class="lp-platforms">
{platforms}
    </ul>

    <p class="lp-foot">
{editorial}      <a href="/">More from {artist} &rarr;</a><br>
      &copy; 2026 Urban Mind State Publishing. Human-written, AI-assisted, fully disclosed.
    </p>

  </div>
</main>

<script>
  /* Lets track.js attribute an outbound click to this page's song even when
     the link carries no data-song-* attributes. */
  window.FO_PAGE_SONG = "{title_js}";
  window.FO_PAGE_SONG_ID = "{slug}";
</script>
<script src="/js/analytics-config.js?v=1"></script>
<script src="/js/track.js?v=1"></script>
<script defer src="/js/player.js?v=1"></script>
</body>
</html>
"""


# ----------------------------------------------------------------- asset build

def build_audio(rel):
    out = os.path.join(HERE, "audio", rel["slug"] + ".mp3")
    src = os.path.join(MASTERS, rel["master"])

    if not os.path.exists(src):
        problem("master not found for %s: %s" % (rel["slug"], src))
        return None

    if need(out) and not CHECK:
        os.makedirs(os.path.dirname(out), exist_ok=True)
        print("  encoding audio/%s.mp3" % rel["slug"])
        run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", src,
             "-codec:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "2",
             "-write_xing", "1", "-id3v2_version", "3",
             "-metadata", "title=" + rel["title"],
             "-metadata", "artist=Finn Ominal",
             "-metadata", "date=" + rel["released"][:4],
             "-metadata", "copyright=(C) %s Urban Mind State Publishing" % rel["released"][:4],
             out])

    if os.path.exists(out):
        actual = probe_duration(out)
        if abs(actual - rel["duration"]) > 1.5:
            problem("%s: releases.json says duration %ds, the audio is %.0fs"
                    % (rel["slug"], rel["duration"], actual))
    return out


def build_covers(rel):
    src = os.path.join(HERE, "assets", rel["cover"])
    c760 = "%s-cover-760.webp" % rel["slug"]
    t176 = "%s-thumb-176.webp" % rel["slug"]

    if not os.path.exists(src):
        problem("cover not found for %s: assets/%s" % (rel["slug"], rel["cover"]))
        return c760, t176

    for name, size in ((c760, 760), (t176, 176)):
        dst = os.path.join(HERE, "assets", name)
        if need(dst) and not CHECK:
            print("  rendering assets/%s" % name)
            run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", src,
                 "-vf", "scale=%d:%d:flags=lanczos" % (size, size),
                 "-quality", "78", dst])
    return c760, t176


# ----------------------------------------------------------------- page build

def write_page(rel, nxt, path, page_url, canonical, cfg, indexable=False):
    editorial = ""
    if rel.get("editorial"):
        editorial = ('      <a href="%s">Story &amp; lyrics for %s &rarr;</a><br>\n'
                     % (esc(rel["editorial"]), esc(rel["title"])))

    html = PAGE.format(
        artist        = esc(cfg["artist"]),
        handle        = esc(cfg["handle"]),
        site          = cfg["site"],
        title         = esc(rel["title"]),
        title_js      = rel["title"].replace('"', '\\"'),
        slug          = esc(rel["slug"]),
        blurb         = esc(rel.get("blurb") or rel.get("genre") or "Out Now"),
        blurb_plain   = esc(rel.get("genre") or "New music"),
        duration      = int(rel["duration"]),
        cover_src     = esc(rel["cover"]),
        cover_760     = esc("%s-cover-760.webp" % rel["slug"]),
        thumb         = esc("%s-thumb-176.webp" % rel["slug"]),
        next_slug     = esc(nxt["slug"]),
        next_title    = esc(nxt["title"]),
        next_thumb    = esc("%s-thumb-176.webp" % nxt["slug"]),
        next_duration = int(nxt["duration"]),
        platforms     = platform_buttons(rel),
        editorial     = editorial,
        page_url      = page_url,
        canonical     = canonical,
        robots        = "index, follow, max-image-preview:large" if indexable else "noindex, follow",
    )

    if CHECK:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print("  wrote %s" % os.path.relpath(path, HERE).replace("\\", "/"))


# ----------------------------------------------------------------- main

def main():
    with open(os.path.join(HERE, "releases.json"), encoding="utf-8") as f:
        cfg = json.load(f)

    rels = cfg["releases"]
    if not rels:
        print("releases.json has no releases"); return 1

    seen = set()
    for r in rels:
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", r["slug"]):
            problem("slug %r must be lower-case words joined by hyphens" % r["slug"])
        if r["slug"] in seen:
            problem("duplicate slug %r" % r["slug"])
        seen.add(r["slug"])

    print("Assets")
    for r in rels:
        build_audio(r)
        build_covers(r)

    print("Pages")
    for r in rels:
        # "Another track" is always the newest release that is not this one, so
        # every page — including a two-year-old campaign page — pushes people
        # toward the current single.
        nxt = rels[1] if r is rels[0] and len(rels) > 1 else rels[0]

        write_page(r, nxt,
                   os.path.join(HERE, "listen", r["slug"], "index.html"),
                   page_url  = "%s/listen/%s/" % (cfg["site"], r["slug"]),
                   canonical = r.get("editorial") and (cfg["site"] + r["editorial"])
                               or "%s/listen/%s/" % (cfg["site"], r["slug"]),
                   cfg=cfg, indexable=not r.get("editorial"))

    newest = rels[0]
    write_page(newest, rels[1] if len(rels) > 1 else newest,
               os.path.join(HERE, "latest", "index.html"),
               page_url  = "%s/latest/" % cfg["site"],
               # /latest/ points at the stable page for whatever it is serving
               # today, so the two never compete and the canonical is honest.
               canonical = "%s/listen/%s/" % (cfg["site"], newest["slug"]),
               cfg=cfg)

    print("")
    if problems:
        print("%d problem(s):" % len(problems))
        for p in problems:
            print("  - " + p)
        return 1
    print("OK — /latest/ is serving %r. %d release page(s)."
          % (newest["title"], len(rels)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
