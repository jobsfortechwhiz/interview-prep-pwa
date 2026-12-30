import fs from 'node:fs/promises';
import path from 'node:path';

const BLOG = 'https://interviewprepforinsiders.blogspot.com';
const ROOT = path.resolve('public');
const BATCH = 100;
const pause = ms => new Promise(r => setTimeout(r, ms));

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
function linksOf(entry) { return entry.link || []; }
function alternateUrl(entry) {
  return linksOf(entry).find(x => x.rel === 'alternate')?.href || '';
}
function labelsOf(entry) { return (entry.category || []).map(x => x.term).filter(Boolean); }
function slugFrom(url, id) {
  const fromUrl = (url.split('/').filter(Boolean).pop() || '').replace(/\.html?.*$/i, '');
  const cleaned = fromUrl.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || encodeURIComponent(id).replace(/%/g, '_');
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
async function* fetchFeed(kind) {
  const endpoint = kind === 'post' ? 'posts' : 'pages';
  let start = 1;
  let expected = Infinity;
  let batchNo = 0;
  while (start <= expected) {
    const url = `${BLOG}/feeds/${endpoint}/default?alt=json&max-results=${BATCH}&start-index=${start}`;
    let response;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        response = await fetch(url, { headers: { 'User-Agent': 'InterviewPrepPWAArchiveSync/1.0' } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        break;
      } catch (err) {
        if (attempt === 4) throw new Error(`${kind} feed failed at start-index ${start}: ${err.message}`);
        await pause(1200 * attempt);
      }
    }
    const json = await response.json();
    const feed = json.feed || {};
    expected = Number(feed['openSearch$totalResults']?.$t || 0);
    const entries = feed.entry || [];
    for (const entry of entries) {
      const item = mapEntry(entry, kind);
      if (item.id) yield item;
    }
    console.log(`${kind}: batch ${++batchNo}, received ${entries.length}, total reported ${expected}`);
    if (!entries.length || entries.length < BATCH) break;
    start += entries.length;
    await pause(250);
  }
}

async function syncKind(kind) {
  const folder = path.join(ROOT, 'data', kind === 'post' ? 'posts' : 'pages');
  const indexFile = path.join(ROOT, 'data', kind === 'post' ? 'posts-index.json' : 'pages-index.json');
  const oldIndex = await readJson(indexFile, []);
  const oldById = new Map(oldIndex.map(x => [x.id, x]));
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
  // Keep previously archived entries even when Blogger no longer returns them.
  const archive = [...oldById.values()].sort((a, b) => (b.updated || b.published).localeCompare(a.updated || a.published));
  await writeJson(indexFile, archive);
  console.log(`${kind}s: fetched ${fetched}; added ${added}; updated ${updated}; archive now contains ${archive.length}.`);
}

await fs.mkdir(path.join(ROOT, 'data'), { recursive: true });
await syncKind('post');
await syncKind('page');
console.log('Blogger archive sync completed.');
