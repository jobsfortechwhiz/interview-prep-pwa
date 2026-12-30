import fs from 'node:fs/promises';
import path from 'node:path';

const BLOG = 'https://interviewprepforinsiders.blogspot.com';
const ROOT = path.resolve('public');
const BATCH = 100;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let BLOG_ID = '';

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch { return fallback; }
}
async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value), 'utf8');
}
function textOf(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  return node.$t || '';
}
function alternateUrl(entry) {
  return (entry.link || []).find(link => link.rel === 'alternate')?.href || '';
}
function labelsOf(entry) { return (entry.category || []).map(item => item.term).filter(Boolean); }
function slugFrom(url, id) {
  const last = (url.split('/').filter(Boolean).pop() || '').replace(/\.html?.*$/i, '');
  return last.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || encodeURIComponent(id).replace(/%/g, '_');
}
function rememberBlogId(feed) {
  const id = textOf(feed?.id).match(/blog-(\d+)/)?.[1];
  if (id) BLOG_ID = id;
}
function mapEntry(entry, kind) {
  const id = textOf(entry.id);
  const url = alternateUrl(entry);
  const content = textOf(entry.content) || textOf(entry.summary);
  const summary = textOf(entry.summary) || content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 360);
  return {
    id,
    slug: slugFrom(url, id),
    title: textOf(entry.title) || 'Untitled',
    published: textOf(entry.published),
    updated: textOf(entry.updated),
    author: entry.author?.[0]?.name?.$t || '',
    labels: labelsOf(entry),
    summary,
    content,
    url,
    kind
  };
}

async function requestFeed(url, kind, start) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'InterviewPrepPWAArchiveSync/2.0', 'Accept': 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.text();
      let json;
      try { json = JSON.parse(body); }
      catch { throw new Error(`non-JSON response (${body.slice(0, 100).replace(/\s+/g, ' ')})`); }
      if (!json.feed || typeof json.feed !== 'object') throw new Error('JSON response did not contain a Blogger feed object');
      rememberBlogId(json.feed);
      return json.feed;
    } catch (error) {
      lastError = error;
      if (attempt < 4) await pause(1000 * attempt);
    }
  }
  throw new Error(`${kind} feed failed at start-index ${start}: ${lastError?.message || 'unknown error'}`);
}

async function* fetchFeed(kind) {
  const endpoint = kind === 'post' ? 'posts' : 'pages';
  let start = 1;
  let expected = Infinity;
  let batchNo = 0;
  let totalFetched = 0;
  while (start <= expected) {
    const query = `alt=json&max-results=${BATCH}&start-index=${start}`;
    const candidates = [`${BLOG}/feeds/${endpoint}/default?${query}`];
    // Blogger's canonical host endpoint is a useful fallback for static Pages feeds.
    if (kind === 'page' && BLOG_ID) candidates.push(`https://www.blogger.com/feeds/${BLOG_ID}/pages/default?${query}`);
    let feed, errors = [];
    for (const url of candidates) {
      try {
        feed = await requestFeed(url, kind, start);
        if ((feed.entry || []).length || url === candidates[candidates.length - 1]) break;
      } catch (error) { errors.push(`${url}: ${error.message}`); }
    }
    if (!feed) throw new Error(errors.join(' | ') || `${kind} feed could not be read`);
    const entries = feed.entry || [];
    expected = Number(feed['openSearch$totalResults']?.$t || entries.length || 0);
    for (const entry of entries) {
      const item = mapEntry(entry, kind);
      if (item.id) { totalFetched++; yield item; }
    }
    console.log(`${kind}: batch ${++batchNo}, received ${entries.length}, total reported ${expected}`);
    if (!entries.length || entries.length < BATCH) break;
    start += entries.length;
    await pause(200);
  }
  console.log(`${kind}: total fetched this run ${totalFetched}`);
}

async function syncKind(kind) {
  const folderName = kind === 'post' ? 'posts' : 'pages';
  const folder = path.join(ROOT, 'data', folderName);
  const indexFile = path.join(ROOT, 'data', `${folderName}-index.json`);
  const oldIndex = await readJson(indexFile, []);
  const oldById = new Map(oldIndex.map(item => [item.id, item]));
  let fetched = 0, added = 0, updated = 0;

  for await (const item of fetchFeed(kind)) {
    fetched++;
    const old = oldById.get(item.id);
    const merged = { ...old, ...item };
    if (!old) added++;
    else if (old.updated !== item.updated || old.title !== item.title) updated++;
    const detail = { ...merged, content: item.content };
    delete merged.content;
    oldById.set(item.id, merged);
    const filename = `${encodeURIComponent(item.id).replace(/%/g, '_')}.json`;
    await writeJson(path.join(folder, filename), detail);
  }

  // Preserve old archive entries: Blogger-side deletions never erase archived content.
  const archive = [...oldById.values()].sort((a, b) => (b.updated || b.published || '').localeCompare(a.updated || a.published || ''));
  if (fetched === 0 && archive.length === 0) {
    throw new Error(`No ${folderName} were returned and no older archive exists. Build stopped instead of publishing an empty ${folderName} index. Check that the Blogger blog is public and inspect ${BLOG}/feeds/${endpointFor(kind)}/default?alt=json.`);
  }
  await writeJson(indexFile, archive);
  console.log(`${folderName}: fetched ${fetched}; added ${added}; updated ${updated}; archive now contains ${archive.length}.`);
  return { fetched, archived: archive.length };
}
function endpointFor(kind) { return kind === 'post' ? 'posts' : 'pages'; }

await fs.mkdir(path.join(ROOT, 'data'), { recursive: true });
const postStats = await syncKind('post');
const pageStats = await syncKind('page');
await writeJson(path.join(ROOT, 'data', 'sync-report.json'), {
  syncedAt: new Date().toISOString(),
  blog: BLOG,
  posts: postStats,
  pages: pageStats
});
console.log('Blogger archive sync completed successfully.');
