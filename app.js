// Movie Finder: static, no build step, no ads, no trackers.
// Data: TMDB API (metadata) + TMDB watch/providers (powered by JustWatch). Links out to legal services only.
const CFG = window.MF_CONFIG || {};
const REGION = CFG.REGION || 'US';
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
const $app = document.getElementById('app');
const $q = document.getElementById('q');
const $toast = document.getElementById('toast');

// ---------- small helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const enc = encodeURIComponent;
const yearOf = d => (d || '').slice(0, 4);
const fmtRuntime = m => m ? (m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60 ? (m % 60) + 'm' : '') : m + 'm').trim() : '';
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function toast(msg) { $toast.textContent = msg; $toast.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('show'), 2200); }
const getToken = () => (store.get('mf_token', '') || CFG.TMDB_TOKEN || '').trim();

// ---------- TMDB ----------
const cache = new Map();
class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
async function api(path, params = {}) {
  const token = getToken();
  if (!token) throw new ApiError(0, 'no-token');
  const u = new URL(API + path);
  u.searchParams.set('language', 'en-US');
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.searchParams.set(k, v);
  const headers = { Accept: 'application/json' };
  if (token.startsWith('eyJ')) headers.Authorization = 'Bearer ' + token; else u.searchParams.set('api_key', token);
  const key = u.pathname + u.search.replace(/api_key=[^&]*&?/, '');
  if (cache.has(key)) return cache.get(key);
  const res = await fetch(u, { headers, referrerPolicy: 'no-referrer' });
  if (res.status === 401 || res.status === 403) throw new ApiError(401, 'bad-token');
  if (!res.ok) throw new ApiError(res.status, 'TMDB error ' + res.status);
  const data = await res.json();
  cache.set(key, data);
  return data;
}
const FREE_MONETIZATION = 'free|ads';
// TMDB watch provider ids for free services (Tubi, Pluto TV, Prime Video with Ads/Freevee, Plex, Roku Channel, Kanopy, Hoopla, YouTube Free, Crackle)
const FREE_PROVIDER_IDS = [73, 300, 2100, 613, 538, 207, 191, 212, 235, 12];
const SECTIONS = {
  movie: { popular: ['Popular', '/movie/popular'], top_rated: ['Top rated', '/movie/top_rated'], now_playing: ['In theaters', '/movie/now_playing'], upcoming: ['Upcoming', '/movie/upcoming'], trending: ['Trending', '/trending/movie/week'] },
  tv: { popular: ['Popular', '/tv/popular'], top_rated: ['Top rated', '/tv/top_rated'], on_the_air: ['On the air', '/tv/on_the_air'], airing_today: ['Airing today', '/tv/airing_today'], trending: ['Trending', '/trending/tv/week'] },
};
const discoverFree = (type, page = 1, sort = 'popularity.desc') => api('/discover/' + type, {
  watch_region: REGION, with_watch_monetization_types: FREE_MONETIZATION, sort_by: sort, page, include_adult: 'false',
  ...(type === 'movie' ? { 'vote_count.gte': 50 } : { 'vote_count.gte': 30 }),
});

// ---------- watchlist ----------
const WL_KEY = 'mf_watchlist';
const wlGet = () => store.get(WL_KEY, []);
const wlHas = (type, id) => wlGet().some(x => x.type === type && x.id === id);
function wlToggle(item) {
  let l = wlGet();
  if (l.some(x => x.type === item.type && x.id === item.id)) { l = l.filter(x => !(x.type === item.type && x.id === item.id)); toast('Removed from watchlist'); }
  else { l.unshift({ ...item, added: Date.now() }); toast('Added to watchlist'); }
  store.set(WL_KEY, l);
  return wlHas(item.type, item.id);
}
const itemFrom = (r, forcedType) => {
  const type = forcedType || r.media_type || (r.title ? 'movie' : 'tv');
  return { id: r.id, type, title: r.title || r.name || '', year: yearOf(r.release_date || r.first_air_date), poster: r.poster_path || '', rating: r.vote_average || 0 };
};

// ---------- where-to-watch link building ----------
// TMDB only gives one JustWatch link per title. For known services we build that service's own search link
// for the title; anything else falls back to the JustWatch page.
const SERVICE_LINKS = [
  [/^tubi/i, t => 'https://tubitv.com/search/' + enc(t)],
  [/pluto/i, t => 'https://pluto.tv/us/search/details?query=' + enc(t)],
  [/plex/i, t => 'https://watch.plex.tv/search?q=' + enc(t)],
  [/roku/i, t => 'https://therokuchannel.roku.com/search/' + enc(t)],
  [/kanopy/i, t => 'https://www.kanopy.com/en/search?query=' + enc(t)],
  [/hoopla/i, t => 'https://www.hoopladigital.com/search?q=' + enc(t)],
  [/youtube/i, t => 'https://www.youtube.com/results?search_query=' + enc(t + ' full movie')],
  [/crackle/i, t => 'https://www.crackle.com/search?q=' + enc(t)],
  [/freevee|with ads/i, t => 'https://www.amazon.com/s?k=' + enc(t) + '&i=instant-video'],
  [/amazon|prime video/i, t => 'https://www.amazon.com/s?k=' + enc(t) + '&i=instant-video'],
  [/netflix/i, t => 'https://www.netflix.com/search?q=' + enc(t)],
  [/disney/i, t => 'https://www.disneyplus.com/search?q=' + enc(t)],
  [/hulu/i, t => 'https://www.hulu.com/search?q=' + enc(t)],
  [/^max$|hbo/i, t => 'https://play.max.com/search?q=' + enc(t)],
  [/apple tv/i, t => 'https://tv.apple.com/search?term=' + enc(t)],
  [/peacock/i, t => 'https://www.peacocktv.com/search?q=' + enc(t)],
  [/paramount/i, t => 'https://www.paramountplus.com/search/?q=' + enc(t)],
  [/google play/i, t => 'https://play.google.com/store/search?q=' + enc(t) + '&c=movies'],
  [/fandango|vudu/i, t => 'https://www.fandangoathome.com/search?q=' + enc(t)],
  [/amc/i, t => 'https://www.amcplus.com/search?q=' + enc(t)],
  [/starz/i, t => 'https://www.starz.com/us/en/search?q=' + enc(t)],
  [/mubi/i, t => 'https://mubi.com/en/search/films?query=' + enc(t)],
];
function providerLink(p, title, jw) {
  for (const [re, fn] of SERVICE_LINKS) if (re.test(p.provider_name)) return { href: fn(title), exact: true };
  return { href: jw, exact: false };
}
const FREE_NAME_RE = /tubi|pluto|plex|roku|kanopy|hoopla|youtube|crackle|freevee|with ads/i;
function groupProviders(wp) {
  const r = (wp && wp.results && wp.results[REGION]) || null;
  if (!r) return null;
  const seen = new Set();
  const uniq = (arr, tag) => (arr || []).filter(p => { const k = tag + p.provider_id; if (seen.has(k)) return false; seen.add(k); return true; });
  const free = [...uniq(r.free, 'free'), ...uniq(r.ads, 'ads')];
  free.sort((a, b) => a.display_priority - b.display_priority);
  const sub = uniq(r.flatrate, 'sub');
  const rent = (r.rent || []).map(p => ({ ...p, tag: 'Rent' }));
  const buy = (r.buy || []).map(p => ({ ...p, tag: 'Buy' }));
  const rb = []; const rbSeen = new Map();
  for (const p of [...rent, ...buy]) { if (rbSeen.has(p.provider_id)) rbSeen.get(p.provider_id).tag = 'Rent / Buy'; else { rbSeen.set(p.provider_id, p); rb.push(p); } }
  return { link: r.link, free, sub, rb };
}

// ---------- components ----------
const poster = (path, title, size = 'w342') => path
  ? '<img class="poster-img" loading="lazy" decoding="async" alt="' + esc(title) + ' poster" src="' + IMG + size + path + '">'
  : '<div class="poster-img ph" aria-hidden="true"><span>' + esc(title) + '</span></div>';
function card(it) {
  const saved = wlHas(it.type, it.id);
  return '<article class="card" data-type="' + it.type + '" data-id="' + it.id + '">' +
    '<a class="card-link" href="#/title/' + it.type + '/' + it.id + '" aria-label="' + esc(it.title) + (it.year ? ' (' + it.year + ')' : '') + '">' + poster(it.poster, it.title) + '</a>' +
    '<button class="save' + (saved ? ' on' : '') + '" type="button" aria-label="' + (saved ? 'Remove from' : 'Add to') + ' watchlist" aria-pressed="' + saved + '" data-save>' + (saved ? '&#9733;' : '&#9734;') + '</button>' +
    (it.rating ? '<span class="rate">&#9733; ' + it.rating.toFixed(1) + '</span>' : '') +
    '<div class="card-meta"><h3>' + esc(it.title) + '</h3><p>' + (it.year || '&nbsp;') + ' &middot; ' + (it.type === 'tv' ? 'TV' : 'Movie') + '</p></div></article>';
}
const grid = items => '<div class="grid">' + items.map(card).join('') + '</div>';
const row = (title, items, more) => '<section class="row"><div class="row-head"><h2>' + esc(title) + '</h2>' + (more ? '<a class="more" href="' + more + '">See all</a>' : '') + '</div><div class="scroller" role="list">' + items.map(i => '<div class="scroll-item" role="listitem">' + card(i) + '</div>').join('') + '</div></section>';
const spinner = '<div class="center"><div class="spin" role="status" aria-label="Loading"></div></div>';
const errorBox = (msg, retry = true) => '<div class="notice"><p>' + esc(msg) + '</p>' + (retry ? '<button class="btn" data-retry>Try again</button>' : '') + '</div>';

function setupView(badToken) {
  return '<div class="setup"><h1>Connect TMDB (free)</h1>' +
    (badToken ? '<p class="warn">That token was rejected by TMDB. Double-check it and try again.</p>' : '') +
    '<p>This site gets movie info from TMDB, which is free for personal use. Create a free account at <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">themoviedb.org &rarr; Settings &rarr; API</a> and copy the <b>API Read Access Token</b> (the long one).</p>' +
    '<form id="tokenForm" class="stack"><label for="tok">API Read Access Token</label><input id="tok" class="field" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="eyJhbGciOi..." required><button class="btn primary" type="submit">Save &amp; start</button></form>' +
    '<p class="fine">The token stays in this browser only (localStorage). It is read-only and sent only to api.themoviedb.org.</p></div>';
}

// ---------- views ----------
async function homeView() {
  $app.innerHTML = '<div class="page">' + spinner + '</div>';
  const [trend, freeM, freeT, popM, popT, topM] = await Promise.all([
    api('/trending/all/day'), discoverFree('movie'), discoverFree('tv'), api('/movie/popular'), api('/tv/popular'), api('/movie/top_rated'),
  ]);
  const mk = (d, t) => d.results.filter(r => t || r.media_type !== 'person').map(r => itemFrom(r, t));
  $app.innerHTML = '<div class="page">' +
    row('Trending today', mk(trend), '#/browse/movie/trending') +
    row('Free movies (US)', mk(freeM, 'movie'), '#/free') +
    row('Free TV (US)', mk(freeT, 'tv'), '#/free/tv') +
    row('Popular movies', mk(popM, 'movie'), '#/browse/movie/popular') +
    row('Popular TV', mk(popT, 'tv'), '#/browse/tv/popular') +
    row('Top rated movies', mk(topM, 'movie'), '#/browse/movie/top_rated') +
    '</div>';
}

async function browseView(type, section, page = 1, append = false) {
  const sec = SECTIONS[type] || SECTIONS.movie; if (!sec[section]) section = 'popular';
  if (!append) {
    $app.innerHTML = '<div class="page"><h1>Browse</h1>' + typeTabs('#/browse/', type, section) +
      '<div class="chips" role="tablist">' + Object.entries(sec).map(([k, v]) => '<a class="chip' + (k === section ? ' on' : '') + '" href="#/browse/' + type + '/' + k + '">' + v[0] + '</a>').join('') + '</div>' +
      '<div id="results">' + spinner + '</div></div>';
  }
  const d = await api(sec[section][1], { page });
  const items = d.results.filter(r => r.media_type !== 'person').map(r => itemFrom(r, type));
  fillResults(items, d.page < Math.min(d.total_pages, 500), p => browseView(type, section, p, true), page, append);
}

async function freeView(type = 'movie', page = 1, append = false, sort = store.get('mf_free_sort', 'popularity.desc')) {
  if (!append) {
    $app.innerHTML = '<div class="page"><h1>Free to watch</h1><p class="sub">Movies and shows you can stream free right now in the US (Tubi, Pluto TV, Plex, Roku Channel, Kanopy, Hoopla, YouTube and more). Some have ads; Kanopy and Hoopla need a library card.</p>' +
      typeTabs('#/free/', type, '', true) +
      '<div class="chips">' + [['popularity.desc', 'Popular'], ['vote_average.desc', 'Top rated'], ['primary_release_date.desc', 'Newest']].map(([v, l]) => '<button class="chip' + (v === sort ? ' on' : '') + '" data-sort="' + v + '">' + l + '</button>').join('') + '</div>' +
      '<div id="results">' + spinner + '</div></div>';
    $app.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => { store.set('mf_free_sort', b.dataset.sort); freeView(type, 1, false, b.dataset.sort).catch(handleError); }));
  }
  const s = type === 'tv' && sort === 'primary_release_date.desc' ? 'first_air_date.desc' : sort;
  const d = await discoverFree(type, page, s);
  const items = d.results.map(r => itemFrom(r, type));
  fillResults(items, d.page < Math.min(d.total_pages, 500), p => freeView(type, p, true, sort), page, append);
}
function typeTabs(base, type, section, noSection) {
  const suffix = t => noSection ? (t === 'tv' ? 'tv' : '') : t + '/' + (section && SECTIONS[t][section] ? section : 'popular');
  return '<div class="seg" role="tablist"><a class="' + (type === 'movie' ? 'on' : '') + '" href="' + base + suffix('movie') + '">Movies</a><a class="' + (type === 'tv' ? 'on' : '') + '" href="' + base + suffix('tv') + '">TV shows</a></div>';
}
function fillResults(items, hasMore, loadMore, page, append) {
  let box = document.getElementById('results'); if (!box) return;
  if (!append) box.innerHTML = '<div class="grid" id="g"></div><div id="more" class="center"></div>';
  const g = document.getElementById('g');
  if (!items.length && !append) { box.innerHTML = '<div class="notice"><p>Nothing found.</p></div>'; return; }
  g.insertAdjacentHTML('beforeend', items.map(card).join(''));
  const more = document.getElementById('more');
  more.innerHTML = hasMore ? '<button class="btn" id="moreBtn">Load more</button>' : '';
  if (hasMore) document.getElementById('moreBtn').addEventListener('click', e => { e.target.disabled = true; e.target.textContent = 'Loading...'; loadMore(page + 1).catch(handleError); });
}

async function searchView(q) {
  if (document.activeElement !== $q) $q.value = q;
  $app.innerHTML = '<div class="page"><h1>Results for &ldquo;' + esc(q) + '&rdquo;</h1><div id="results">' + spinner + '</div></div>';
  if (!q.trim()) { $app.innerHTML = '<div class="page"><div class="notice"><p>Type a movie or show name above.</p></div></div>'; return; }
  const d = await api('/search/multi', { query: q, include_adult: 'false' });
  const items = d.results.filter(r => r.media_type === 'movie' || r.media_type === 'tv').map(r => itemFrom(r));
  fillResults(items, false, null, 1, false);
}

async function titleView(type, id) {
  $app.innerHTML = '<div class="page">' + spinner + '</div>';
  const d = await api('/' + type + '/' + id, { append_to_response: 'videos,credits,watch/providers,release_dates,content_ratings,external_ids' });
  const title = d.title || d.name; const year = yearOf(d.release_date || d.first_air_date);
  document.title = title + ' | Movie Finder';
  const runtime = type === 'movie' ? fmtRuntime(d.runtime) : ((d.episode_run_time && d.episode_run_time[0]) ? fmtRuntime(d.episode_run_time[0]) + ' / ep' : '');
  let cert = '';
  if (type === 'movie') { const us = (d.release_dates?.results || []).find(r => r.iso_3166_1 === 'US'); cert = (us?.release_dates || []).map(x => x.certification).find(Boolean) || ''; }
  else { cert = (d.content_ratings?.results || []).find(r => r.iso_3166_1 === 'US')?.rating || ''; }
  const vids = (d.videos?.results || []).filter(v => v.site === 'YouTube');
  const trailer = vids.find(v => v.type === 'Trailer' && v.official) || vids.find(v => v.type === 'Trailer') || vids.find(v => v.type === 'Teaser') || vids[0];
  const cast = (d.credits?.cast || []).slice(0, 14);
  const dir = type === 'movie' ? (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).join(', ') : (d.created_by || []).map(c => c.name).join(', ');
  const g = groupProviders(d['watch/providers']);
  const jw = (g && g.link) || ('https://www.justwatch.com/us/search?q=' + enc(title));
  const saved = wlHas(type, d.id);
  const meta = [year, cert && '<span class="badge">' + esc(cert) + '</span>', runtime, type === 'tv' && d.number_of_seasons ? d.number_of_seasons + ' season' + (d.number_of_seasons > 1 ? 's' : '') : '', (d.genres || []).map(x => x.name).slice(0, 3).join(', ')].filter(Boolean).join(' &middot; ');

  const provItem = p => { const l = providerLink(p, title, jw); return '<li><a class="prov" href="' + esc(l.href) + '" target="_blank" rel="noopener noreferrer">' +
    (p.logo_path ? '<img alt="" loading="lazy" src="' + IMG + 'w92' + p.logo_path + '">' : '<span class="logo-ph"></span>') +
    '<span class="prov-text"><b>' + esc(p.provider_name) + '</b><small>' + (p.tag ? esc(p.tag) + ' &middot; ' : '') + (l.exact ? 'Search on ' + esc(p.provider_name) : 'Open on JustWatch') + '</small></span><span class="go" aria-hidden="true">&#8599;</span></a></li>'; };
  const provGroup = (label, cls, list, note) => list.length ? '<div class="pgroup ' + cls + '"><h3>' + label + '</h3>' + (note ? '<p class="fine">' + note + '</p>' : '') + '<ul class="provs">' + list.map(provItem).join('') + '</ul></div>' : '';
  let watch;
  if (!g || (!g.free.length && !g.sub.length && !g.rb.length)) watch = '<p class="fine">No US streaming, rental or purchase options are listed for this title right now.</p>';
  else watch = provGroup('Free', 'free', g.free, 'No subscription needed. Some have ads; Kanopy and Hoopla need a library card.') + provGroup('Subscription', 'subs', g.sub) + provGroup('Rent or buy', 'rb', g.rb);

  $app.innerHTML = '<article class="detail"><div class="hero">' +
    (d.backdrop_path ? '<img class="backdrop" alt="" src="' + IMG + 'w780' + d.backdrop_path + '">' : '') + '<div class="hero-fade"></div></div>' +
    '<div class="d-wrap"><div class="d-poster">' + poster(d.poster_path, title, 'w500') + '</div>' +
    '<div class="d-main"><a class="back" href="javascript:history.back()">&larr; Back</a><h1>' + esc(title) + (year ? ' <span class="yr">(' + year + ')</span>' : '') + '</h1>' +
    (d.tagline ? '<p class="tag">' + esc(d.tagline) + '</p>' : '') +
    '<p class="meta">' + (d.vote_average ? '<span class="score">&#9733; ' + d.vote_average.toFixed(1) + '</span> ' : '') + meta + '</p>' +
    '<div class="actions"><button id="wlBtn" class="btn primary' + (saved ? ' on' : '') + '" type="button" aria-pressed="' + saved + '">' + (saved ? '&#9733; In watchlist' : '&#9734; Add to watchlist') + '</button>' +
    '<a class="btn" href="' + esc(jw) + '" target="_blank" rel="noopener noreferrer">All options on JustWatch &#8599;</a></div>' +
    '<h2>Overview</h2><p class="over">' + esc(d.overview || 'No overview available.') + '</p>' +
    (dir ? '<p class="fine">' + (type === 'movie' ? 'Directed by ' : 'Created by ') + '<b>' + esc(dir) + '</b></p>' : '') +
    '<h2>Where to watch in the ' + REGION + '</h2><div class="watch">' + watch + '</div>' +
    '<h2>Trailer</h2>' + (trailer ? '<div class="trailer" id="trailer" data-yt="' + esc(trailer.key) + '"><button type="button" class="play" aria-label="Play trailer">' +
      '<img alt="" loading="lazy" src="' + (d.backdrop_path ? IMG + 'w780' + d.backdrop_path : '') + '"><span class="play-btn">&#9654;</span><span class="play-note">Tap to load the YouTube trailer</span></button></div>' : '<p class="fine">No trailer available.</p>') +
    (cast.length ? '<h2>Cast</h2><ul class="cast">' + cast.map(c => '<li>' + (c.profile_path ? '<img alt="" loading="lazy" src="' + IMG + 'w185' + c.profile_path + '">' : '<span class="avatar-ph"></span>') + '<b>' + esc(c.name) + '</b><small>' + esc(c.character || '') + '</small></li>').join('') + '</ul>' : '') +
    '</div></div></article>';

  document.getElementById('wlBtn').addEventListener('click', e => {
    const on = wlToggle({ id: d.id, type, title, year, poster: d.poster_path || '', rating: d.vote_average || 0 });
    e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-pressed', on);
    e.currentTarget.innerHTML = on ? '&#9733; In watchlist' : '&#9734; Add to watchlist';
  });
  const tr = document.getElementById('trailer');
  if (tr) tr.querySelector('.play').addEventListener('click', () => {
    // privacy-friendly embed: nothing from YouTube loads until you tap play
    tr.innerHTML = '<iframe title="' + esc(title) + ' trailer" src="https://www.youtube-nocookie.com/embed/' + enc(tr.dataset.yt) + '?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
  });
}

function watchlistView() {
  const l = wlGet();
  $app.innerHTML = '<div class="page"><h1>Watchlist</h1>' + (l.length ? '<p class="sub">Saved on this device only.</p>' + grid(l) : '<div class="notice"><p>Nothing saved yet. Tap the star on any title to add it.</p><a class="btn primary" href="#/free">Find something free</a></div>') + '</div>';
}

function settingsView() {
  const has = !!store.get('mf_token', '');
  $app.innerHTML = '<div class="page narrow"><h1>Settings</h1>' +
    '<section class="panel"><h2>TMDB access token</h2><p class="fine">' + (getToken() ? (has ? 'Using the token saved in this browser.' : 'Using the token built into this site.') : 'No token set.') + '</p>' +
    '<form id="tokenForm" class="stack"><label for="tok">API Read Access Token</label><input id="tok" class="field" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a new token"><button class="btn primary" type="submit">Save token</button>' + (has ? '<button class="btn" type="button" id="clearTok">Remove saved token</button>' : '') + '</form></section>' +
    '<section class="panel"><h2>Watchlist</h2><p class="fine">' + wlGet().length + ' saved titles.</p><div class="actions"><button class="btn" id="exportWl" type="button">Copy as text</button><button class="btn danger" id="clearWl" type="button">Clear watchlist</button></div></section>' +
    '<section class="panel"><h2>About</h2><p class="fine">Movie Finder shows info and links out to legal services. It does not host, embed, or link to pirated streams, and it has no ads or trackers. Trailers use YouTube&rsquo;s privacy-enhanced player and only load when you tap play.</p>' +
    '<p class="fine">This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability data provided by JustWatch.</p></section></div>';
  bindTokenForm();
  document.getElementById('clearTok')?.addEventListener('click', () => { localStorage.removeItem('mf_token'); cache.clear(); settingsView(); toast('Token removed'); });
  document.getElementById('clearWl').addEventListener('click', () => { if (confirm('Clear your whole watchlist?')) { store.set(WL_KEY, []); settingsView(); } });
  document.getElementById('exportWl').addEventListener('click', async () => { const t = wlGet().map(x => x.title + (x.year ? ' (' + x.year + ')' : '')).join('\n'); try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Copy not allowed here'); } });
}
function bindTokenForm() {
  const f = document.getElementById('tokenForm'); if (!f) return;
  f.addEventListener('submit', e => { e.preventDefault(); const v = document.getElementById('tok').value.trim(); if (!v) return; store.set('mf_token', v); cache.clear(); toast('Saved'); if (location.hash.startsWith('#/settings')) location.hash = '#/'; else route(); });
}

// ---------- router ----------
let debounce;
let navToken = 0;
function setNav(name) { document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === name)); }
function handleError(err) {
  if (err instanceof ApiError && (err.status === 0 || err.status === 401)) { $app.innerHTML = '<div class="page">' + setupView(err.status === 401) + '</div>'; bindTokenForm(); return; }
  console.error(err);
  $app.innerHTML = '<div class="page">' + errorBox(err.message === 'Failed to fetch' ? 'Could not reach TMDB. Check your connection.' : (err.message || 'Something went wrong.')) + '</div>';
  $app.querySelector('[data-retry]')?.addEventListener('click', route);
}
async function route() {
  const my = ++navToken;
  clearTimeout(debounce);
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  const [a, b, c] = parts;
  document.title = 'Movie Finder';
  try {
    window.scrollTo(0, 0);
    if (!a) { setNav('home'); if (!getToken()) throw new ApiError(0); await homeView(); }
    else if (a === 'browse') { setNav('browse'); await browseView(b === 'tv' ? 'tv' : 'movie', c || 'popular'); }
    else if (a === 'free') { setNav('free'); await freeView(b === 'tv' ? 'tv' : 'movie'); }
    else if (a === 'title') { setNav(''); await titleView(b === 'tv' ? 'tv' : 'movie', Number(c)); }
    else if (a === 'search') { setNav(''); await searchView(parts.slice(1).join('/')); }
    else if (a === 'watchlist') { setNav('watchlist'); watchlistView(); }
    else if (a === 'settings') { setNav('settings'); settingsView(); }
    else location.hash = '#/';
  } catch (e) { if (my === navToken) handleError(e); }
}
window.addEventListener('hashchange', route);

// save buttons on cards (event delegation)
document.addEventListener('click', e => {
  const b = e.target.closest('[data-save]'); if (!b) return;
  e.preventDefault();
  const c = b.closest('.card'); const type = c.dataset.type; const id = Number(c.dataset.id);
  const title = c.querySelector('h3').textContent;
  const prev = wlGet().find(x => x.type === type && x.id === id);
  const src = prev || { id, type, title, year: (c.querySelector('p').textContent.match(/^\d{4}/) || [''])[0], poster: (c.querySelector('img.poster-img')?.getAttribute('src') || '').replace(/^.*\/t\/p\/w\d+/, ''), rating: parseFloat(c.querySelector('.rate')?.textContent.replace(/[^\d.]/g, '')) || 0 };
  const on = wlToggle(src);
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.innerHTML = on ? '&#9733;' : '&#9734;';
  b.setAttribute('aria-label', (on ? 'Remove from' : 'Add to') + ' watchlist');
  if (location.hash.startsWith('#/watchlist') && !on) setTimeout(watchlistView, 150);
});

// search
document.getElementById('searchForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $q.value.trim(); if (!v) return; $q.blur();
  const target = '#/search/' + enc(v);
  if (location.hash === target) route(); else location.hash = target;
});
$q.addEventListener('input', () => {
  clearTimeout(debounce);
  const v = $q.value.trim(); if (v.length < 2 || !getToken()) return;
  debounce = setTimeout(() => { if (document.activeElement !== $q) return; const target = '#/search/' + enc(v); if (location.hash !== target) { if (location.hash.startsWith('#/search/')) { history.replaceState(null, '', target); route(); } else location.hash = target; } }, 450);
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
route();
