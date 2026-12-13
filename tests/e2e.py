"""Local end-to-end check with a MOCKED TMDB API (no key needed). Run: python3 tests/e2e.py
Serves the site on :8765, intercepts api.themoviedb.org / image.tmdb.org, drives headless Chrome."""
import json, re, subprocess, sys, time, os
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('SHOTS', '/workspace/movie-finder-shots')
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
calls = []
def mk(i, kind):
    return {"id": i, "media_type": kind, ("title" if kind == "movie" else "name"): f"Mock {kind} {i}", ("release_date" if kind == "movie" else "first_air_date"): "2024-05-01",
            "poster_path": f"/p{i}.jpg", "backdrop_path": f"/b{i}.jpg", "vote_average": 6.5 + (i % 30) / 10, "overview": "Mock overview."}
def lst(kind, n=20, base=0, page=1):
    return {"page": page, "total_pages": 3, "results": [mk(base + i, kind) for i in range(1, n + 1)]}
def prov(i, n, pr=1): return {"provider_id": i, "provider_name": n, "logo_path": f"/l{i}.jpg", "display_priority": pr}
def detail(kind, i):
    d = mk(i, kind); d.update({"genres": [{"name": "Drama"}, {"name": "Comedy"}], "tagline": "A mock tagline", "runtime": 118, "episode_run_time": [45], "number_of_seasons": 3,
        "overview": "A long mock overview " * 12, "created_by": [{"name": "Jane Creator"}],
        "videos": {"results": [{"site": "YouTube", "type": "Trailer", "official": True, "key": "dQw4w9WgXcQ"}]},
        "credits": {"cast": [{"name": f"Actor {k}", "character": f"Role {k}", "profile_path": f"/c{k}.jpg"} for k in range(10)], "crew": [{"job": "Director", "name": "Dir Person"}]},
        "release_dates": {"results": [{"iso_3166_1": "US", "release_dates": [{"certification": "PG-13"}]}]},
        "content_ratings": {"results": [{"iso_3166_1": "US", "rating": "TV-MA"}]},
        "watch/providers": {"results": {"US": {"link": "https://www.justwatch.com/us/movie/mock-" + str(i), "free": [prov(73, "Tubi TV", 2), prov(538, "Plex", 5)], "ads": [prov(300, "Pluto TV", 3), prov(9999, "Some Free Thing", 9)],
          "flatrate": [prov(8, "Netflix", 1)], "rent": [prov(2, "Apple TV", 1), prov(3, "Fandango At Home", 2)], "buy": [prov(2, "Apple TV", 1)]}}}})
    return d
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
def handle(route):
    u = route.request.url
    if '127.0.0.1' in u: return route.continue_()
    calls.append(u)
    if 'image.tmdb.org' in u:
        h = (sum(map(ord, u)) * 37) % 360
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl({h},60%,35%)"/><stop offset="1" stop-color="hsl({(h+60)%360},60%,15%)"/></linearGradient></defs><rect width="300" height="450" fill="url(#g)"/></svg>'
        return route.fulfill(status=200, content_type='image/svg+xml', body=svg, headers=CORS)
    auth = route.request.headers.get('authorization', '')
    if 'good-token' not in auth: return route.fulfill(status=401, body='{}', content_type='application/json', headers=CORS)
    m = re.search(r'/3(/.*?)\?', u + '?')
    p = m.group(1)
    page = int((re.search(r'[?&]page=(\d+)', u) or [0, 1])[1])
    if p.startswith('/search/multi'):
        body = {"page": 1, "total_pages": 1, "results": [mk(7, "movie"), mk(8, "tv"), {"id": 5, "media_type": "person", "name": "X"}]}
    elif p.startswith('/discover/'):
        assert 'with_watch_monetization_types=free%7Cads' in u and 'watch_region=US' in u, u
        body = lst(p.split('/')[2], 20, 100 + (page - 1) * 20, page)
    elif p.startswith('/trending/all'): body = {"results": [mk(1, "movie"), mk(2, "tv")] + [mk(i, "movie") for i in range(3, 12)]}
    elif p.startswith('/movie/') and re.match(r'/movie/\d+$', p): body = detail("movie", int(p.split('/')[2]))
    elif p.startswith('/tv/') and re.match(r'/tv/\d+$', p): body = detail("tv", int(p.split('/')[2]))
    elif p.startswith('/tv/'): body = lst("tv", 20, 300, page)
    elif p.startswith('/movie/'): body = lst("movie", 20, 200, page)
    else: body = {"results": []}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body), headers=CORS)
ok = True
def check(name, cond):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name)
errors = []
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(service_workers='block', viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        ctx.route('**/*', handle)
        pg = ctx.new_page()
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        base = 'http://127.0.0.1:8765/'
        # 1. no token -> setup screen
        pg.goto(base); pg.wait_for_selector('.setup')
        check('no-token shows setup screen', 'Connect TMDB' in pg.inner_text('.setup'))
        pg.screenshot(path=f'{SHOTS}/01-setup-390x844.png')
        # bad token
        pg.fill('#tok', 'eyJbad'); pg.click('#tokenForm button'); pg.wait_for_selector('.setup .warn')
        check('bad token rejected with message', True)
        pg.fill('#tok', 'eyJ-good-token'); pg.click('#tokenForm button')
        try:
            pg.wait_for_selector('.row .card', timeout=8000)
        except Exception:
            print('DEBUG', repr(pg.inner_text('main')[:400]), errors[:5], calls[-6:]); raise
        check('home rows render', pg.locator('.row').count() >= 5)
        check('free rows present', 'Free movies' in pg.inner_text('main'))
        pg.wait_for_timeout(400)
        pg.screenshot(path=f'{SHOTS}/02-home-390x844.png')
        # no horizontal overflow
        check('no horizontal page overflow (phone)', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        # 2. search
        pg.fill('#q', 'mock'); pg.press('#q', 'Enter'); pg.wait_for_selector('#g .card')
        check('search shows 2 results (people filtered)', pg.locator('#g .card').count() == 2)
        pg.screenshot(path=f'{SHOTS}/03-search-390x844.png')
        # 3. detail
        pg.click('#g .card >> nth=0 >> a.card-link'); pg.wait_for_selector('.detail .provs')
        t = pg.inner_text('.detail')
        check('detail has title/year/rating', 'Mock movie 7' in t and '(2024)' in t and 'PG-13' in t and '1h 58m' in t)
        check('cast rendered', pg.locator('.cast li').count() == 10)
        groups = pg.locator('.pgroup h3').all_inner_texts()
        check('provider groups Free/Subscription/Rent or buy', [g.lower() for g in groups] == ['free', 'subscription', 'rent or buy'])
        links = pg.eval_on_selector_all('.pgroup.free a.prov', 'els=>els.map(e=>e.href)')
        check('free links go to services (tubi/plex/pluto) + JustWatch fallback', any('tubitv.com/search/Mock%20movie%207' in l for l in links) and any('pluto.tv' in l for l in links) and any('plex.tv' in l for l in links) and any('justwatch.com' in l for l in links))
        check('apple tv Rent / Buy merged', 'Rent / Buy' in pg.inner_text('.pgroup.rb'))
        check('all provider links open new tab safely', pg.eval_on_selector_all('a.prov', 'els=>els.every(e=>e.target==="_blank"&&e.rel.includes("noopener"))'))
        check('no iframe before tap (privacy)', pg.locator('iframe').count() == 0)
        pg.screenshot(path=f'{SHOTS}/04-detail-top-390x844.png')
        pg.locator('.pgroup.free').scroll_into_view_if_needed(); pg.wait_for_timeout(200)
        pg.screenshot(path=f'{SHOTS}/05-detail-providers-390x844.png')
        check('no horizontal overflow on detail (phone)', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        pg.click('.trailer .play')
        pg.wait_for_selector('.trailer iframe')
        check('trailer iframe is youtube-nocookie', 'youtube-nocookie.com/embed/dQw4w9WgXcQ' in pg.get_attribute('.trailer iframe', 'src'))
        # 4. watchlist
        pg.locator('#wlBtn').scroll_into_view_if_needed(); pg.click('#wlBtn')
        check('watchlist saved to localStorage', len(json.loads(pg.evaluate('localStorage.getItem("mf_watchlist")'))) == 1)
        pg.goto(base + '#/free'); pg.wait_for_selector('#g .card')
        check('free filter lists items via discover', pg.locator('#g .card').count() == 20)
        pg.click('#moreBtn'); pg.locator('#g .card').nth(39).wait_for()
        check('load more appends page 2', True)
        pg.screenshot(path=f'{SHOTS}/06-free-390x844.png')
        pg.click('#g .card >> nth=0 >> [data-save]')
        pg.goto(base + '#/watchlist'); pg.wait_for_selector('.grid .card')
        check('watchlist page shows 2 saved', pg.locator('.grid .card').count() == 2)
        pg.screenshot(path=f'{SHOTS}/07-watchlist-390x844.png')
        pg.reload(); pg.wait_for_selector('.grid .card')
        check('watchlist persists after reload', pg.locator('.grid .card').count() == 2)
        pg.click('.card >> nth=0 >> [data-save]'); pg.wait_for_timeout(400)
        check('unsave works', pg.locator('.grid .card').count() == 1)
        # browse + tv detail
        pg.goto(base + '#/browse/tv/top_rated'); pg.wait_for_selector('#g .card')
        pg.click('#g .card >> nth=0 >> a.card-link'); pg.wait_for_selector('.detail .provs')
        check('tv detail: TV-MA + seasons', 'TV-MA' in pg.inner_text('.detail') and '3 seasons' in pg.inner_text('.detail'))
        # 5. landscape phone
        pg.set_viewport_size({'width': 844, 'height': 390})
        pg.goto(base + '#/'); pg.wait_for_selector('.row .card'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{SHOTS}/08-home-landscape-844x390.png')
        check('landscape: nav in header & no overflow', pg.evaluate('getComputedStyle(document.getElementById("nav")).position')=='static' and pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        pg.goto(base + '#/title/movie/7'); pg.wait_for_selector('.detail .provs'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{SHOTS}/09-detail-landscape-844x390.png')
        # overlap check: top-level blocks in detail main column don't overlap each other
        ov = pg.evaluate('''()=>{const els=[...document.querySelectorAll('.d-main > *')].map(e=>e.getBoundingClientRect());for(let i=1;i<els.length;i++){if(els[i].top<els[i-1].bottom-1&&els[i].height>0)return i}return -1}''')
        check('landscape detail: no overlapping blocks', ov == -1)
        # touch targets
        pg.set_viewport_size({'width': 390, 'height': 844}); pg.goto(base + '#/'); pg.wait_for_selector('.row .card')
        small = pg.evaluate('''()=>[...document.querySelectorAll('.nav a,.save,.btn,.chip,.search button')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.height<44||r.width<44)}).length''')
        check('tap targets >= 44px', small == 0)
        # desktop
        pg.set_viewport_size({'width': 1280, 'height': 800}); pg.goto(base + '#/title/movie/7'); pg.wait_for_selector('.detail .provs'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{SHOTS}/10-detail-desktop-1280x800.png')
        # PWA
        mani = pg.evaluate('fetch("manifest.webmanifest").then(r=>r.json())')
        check('manifest has icons incl. maskable', len(mani['icons']) == 3 and any(i.get('purpose') == 'maskable' for i in mani['icons']))
        ctx2 = b.new_context(); p2 = ctx2.new_page(); p2.goto(base); p2.wait_for_timeout(1200)
        check('service worker registered', p2.evaluate('navigator.serviceWorker.getRegistration().then(r=>!!r)'))
        ext = [u for u in calls if not re.match(r'https://(api.themoviedb.org|image.tmdb.org)/', u) and not u.startswith('https://www.youtube-nocookie.com/embed/')]
        if ext: print('EXT', ext[:5])
        check('only TMDB hosts contacted (no trackers/ads)', not ext)
        errs = [e for e in errors if '401' not in e]
        check('no console errors / CSP violations (excluding expected 401 test)', not errs)
        if errs: print(errs[:5])
        b.close()
finally:
    srv.terminate()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
