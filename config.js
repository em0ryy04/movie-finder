// Client config. A TMDB "API Read Access Token" (v4) is TMDB's documented way to
// use the API from a public read-only client. It is read-only and free.
// You can leave this empty and paste the token in the app (Settings), or let the
// GitHub Actions deploy fill it in from the repo secret TMDB_READ_TOKEN.
window.MF_CONFIG = { TMDB_TOKEN: "", REGION: "US" };
