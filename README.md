# Movie Finder

A personal, ad-free movie and TV finder. Search or browse, see poster, rating, cast and trailer, and see **where to watch it legally in the US** (Free, Subscription, Rent/Buy). It links out to the services; it never hosts, embeds or links to pirated streams. No ads, no trackers, no build step.

- Live: https://em0ryy04.github.io/movie-finder/
- Data: [TMDB](https://www.themoviedb.org) API. Where-to-watch data is TMDB's watch/providers endpoint, powered by JustWatch.
- Phone-first PWA (installable), works in landscape and on desktop. Watchlist is stored in localStorage on your device.
- Trailers use the YouTube privacy-enhanced player and only load when you tap play.

## Setup: one free TMDB token

1. Make a free account at themoviedb.org, then Settings -> API and copy the **API Read Access Token** (the long one starting with `eyJ`).
2. Either:
   - open the site, go to Settings (or the first-run screen) and paste it (stored only in your browser), **or**
   - add it as a repo secret named `TMDB_READ_TOKEN` (Settings -> Secrets and variables -> Actions). The Pages workflow bakes it into `config.js` at deploy time so the site works with no setup. It is a read-only token; using it in a public client is TMDB's documented pattern, but note it will be visible in the deployed JS.

## Hosting
Static files only. GitHub Pages: Settings -> Pages -> Source: **GitHub Actions**. The workflow is saved at `deploy/pages.yml` (the push token lacked workflow scope). Copy it to `.github/workflows/pages.yml` (GitHub web UI works) and it deploys on every push to `main`.

## Local run and test
```
python3 -m http.server 8000      # then open http://localhost:8000
python3 tests/e2e.py             # headless Chrome check against a mocked TMDB (needs playwright)
```

## Notes
- "Free" = TMDB `free` + `ads` monetization types in the US (Tubi, Pluto TV, Prime Video with Ads/Freevee, Plex, Roku Channel, Kanopy, Hoopla, YouTube free...). Kanopy and Hoopla need a library card.
- Service links are each service's own search page for the title; services we do not know fall back to the JustWatch page for that title.
- Attribution: This product uses the TMDB API but is not endorsed or certified by TMDB. TODO: add the official TMDB logo from their brand assets page next to the footer text (their terms ask for it).
