INTERVIEW PREP FOR INSIDERS — PAGES FEED FIX

This is a PATCH ZIP for the existing repository, not a replacement of all files.

Overwrite these two files in your repository:
1. scripts/sync-blogger.mjs
2. public/app.js

Then commit and push to GitHub, and let your existing GitLab/Cloudflare deployment run.

Cloudflare Pages build settings:
- Framework preset: None
- Build command: npm run sync
- Build output directory: public
- Root directory: /
- Environment variable: NODE_VERSION=22

What changed:
- Continues syncing posts in batches.
- Syncs Blogger static Pages in batches too.
- Uses the public blog pages feed first and Blogger's canonical feed endpoint as a fallback when a blog ID is available.
- Writes public/data/pages-index.json and individual public/data/pages/*.json files.
- Preserves older archived pages if they disappear from Blogger.
- Fails the build if both the current Pages feed and existing Pages archive are empty, rather than silently publishing an empty Pages tab.
- Writes public/data/sync-report.json with post/page fetched and archive counts.
- Improves the Pages tab labels and empty-state message.

After deployment, check:
https://YOUR-PAGES-DOMAIN.pages.dev/data/pages-index.json
https://YOUR-PAGES-DOMAIN.pages.dev/data/sync-report.json

The pages-index file should contain an array of page records, not [].
