# Interview Prep For Insiders PWA

A Cloudflare Pages-ready app frontend for `https://interviewprepforinsiders.blogspot.com/`. Blogger remains the CMS; this repository stores a static archive generated during the Pages build.

## Large archive design
- The sync script requests Blogger posts/pages in batches of 100 until the feed is exhausted.
- Search and category filtering run against a compact index (title, summary, labels, dates), not every full article body.
- Full article JSON is fetched only when a reader opens an item.
- Existing archive index entries and per-item JSON files are retained when Blogger no longer returns an entry. Blogger deletion therefore does not automatically erase archived content.
- Five items are displayed per page.
- Service worker caches the app shell and full articles after they are opened.

## GitHub → GitLab → Cloudflare Pages
1. Extract this ZIP and upload/push all files to the new GitHub repository.
2. Import/connect that repository to GitLab as you did for TechnologyTalents.
3. Connect the GitLab repository to Cloudflare Pages.
4. Build settings:
   - Framework preset: **None**
   - Build command: **`npm run sync`**
   - Build output directory: **`public`**
   - Root directory: **`/`**
   - Environment variable: **`NODE_VERSION` = `22`**
5. Deploy. Check the build log for `posts: fetched ... archive now contains ...` and `pages: fetched ... archive now contains ...`.

The sync script needs no API key. If Blogger returns a temporary error, the build fails clearly instead of silently publishing a newly empty archive. Re-run the deployment after a temporary feed failure.

## Local test
Requires Node.js 22+:
```bash
npm run sync
npx --yes http-server public -p 8080
```

## Notes
- Replace the three starter icon PNGs in `public/icons/` with your existing Interview Prep brand icons before the final public launch, if desired.
- Put files intended for public direct download in `public/downloads/`; do not put private keys, keystores, passwords, or payment credentials in this repository.
- This package does not contain paid PDFs/APKs or payment credentials.
