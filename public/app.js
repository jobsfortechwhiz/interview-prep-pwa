(() => {
  'use strict';
  const PAGE_SIZE = 5;
  const $ = id => document.getElementById(id);
  const grid = $('postGrid'), status = $('status'), pagination = $('pagination');
  const search = $('search'), category = $('category'), reader = $('reader');
  let view = 'posts', page = 1, posts = [], pages = [], deferredInstall = null;
  $('year').textContent = new Date().getFullYear();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateText = s => { if (!s) return ''; const d = new Date(s); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}); };
  async function getJson(url) { const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`); return r.json(); }
  function currentItems() { return view === 'posts' ? posts : pages; }
  function refreshCategories() {
    const all = [...new Set(posts.flatMap(p => p.labels || []))].sort((a,b)=>a.localeCompare(b));
    category.innerHTML = '<option value="">All topics</option>' + all.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
  }
  function updateControls() {
    const isPages = view === 'pages';
    category.disabled = isPages;
    search.placeholder = isPages ? 'Search important pages…' : 'Search articles, topics or labels…';
    $('backBtn').textContent = isPages ? '← Back to pages' : '← Back to articles';
  }
  function filtered() {
    const q = search.value.trim().toLowerCase(), tag = category.value;
    return currentItems().filter(p => (!tag || view === 'pages' || (p.labels||[]).includes(tag)) && (!q || `${p.title} ${p.summary} ${(p.labels||[]).join(' ')}`.toLowerCase().includes(q)));
  }
  function render() {
    reader.classList.add('hidden'); grid.classList.remove('hidden'); pagination.classList.remove('hidden');
    const list = filtered(), max = Math.max(1,Math.ceil(list.length/PAGE_SIZE)); page = Math.min(page,max);
    const visible = list.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
    const noun = view === 'posts' ? 'articles' : 'pages';
    status.textContent = `${currentItems().length.toLocaleString()} total ${noun} · ${list.length.toLocaleString()} matching · showing ${visible.length ? (page-1)*PAGE_SIZE+1 : 0}–${Math.min(page*PAGE_SIZE,list.length)}`;
    grid.innerHTML = visible.length ? visible.map((p,i)=>`<article class="post-card"><div class="labels">${(p.labels||[]).slice(0,3).map(t=>`<span class="label">${esc(t)}</span>`).join('')}</div><h2>${esc(p.title)}</h2><p>${esc(p.summary || 'Open this item to read the full content.')}</p><div class="meta">${esc(dateText(p.published || p.updated))}${p.author ? ' · '+esc(p.author) : ''}</div><button class="read" data-index="${(page-1)*PAGE_SIZE+i}">Read ${view === 'posts' ? 'article' : 'page'} →</button></article>`).join('') : `<div class="empty">No ${noun} found in this archive. If you expected pages here, check the Pages feed sync report and Cloudflare build log.</div>`;
    pagination.innerHTML = Array.from({length:max},(_,i)=>`<button data-page="${i+1}" class="${page===i+1?'active':''}" ${page===i+1?'aria-current="page"':''}>${i+1}</button>`).join('');
  }
  function safeHtml(html) {
    const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
    doc.querySelectorAll('script,style,object,embed,form,base,meta,link,iframe').forEach(n=>n.remove());
    doc.querySelectorAll('*').forEach(el=>[...el.attributes].forEach(a=>{
      if (/^on/i.test(a.name) || ((a.name==='href'||a.name==='src') && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
    }));
    return doc.body.firstElementChild?.innerHTML || '';
  }
  async function openItem(item) {
    if (!item) return;
    try {
      status.textContent = `Loading full ${view === 'posts' ? 'article' : 'page'}…`;
      const file = encodeURIComponent(item.id).replace(/%/g,'_') + '.json';
      const detail = await getJson(`/data/${view}/${file}`);
      grid.classList.add('hidden'); pagination.classList.add('hidden'); reader.classList.remove('hidden');
      $('articleBody').innerHTML = `<h1>${esc(detail.title)}</h1><p class="meta">${esc(dateText(detail.published || detail.updated))}${detail.author ? ' · '+esc(detail.author) : ''}</p><div class="labels">${(detail.labels||[]).map(t=>`<span class="label">${esc(t)}</span>`).join('')}</div><div class="article-content">${safeHtml(detail.content)}</div><p><a href="${esc(detail.url)}" target="_blank" rel="noopener">View original Blogger ${view === 'posts' ? 'post' : 'page'} ↗</a></p>`;
      window.scrollTo({top:0,behavior:'smooth'});
    } catch (e) { status.textContent = e.message; }
  }
  grid.addEventListener('click', e => { const b=e.target.closest('[data-index]'); if(b) openItem(filtered()[Number(b.dataset.index)]); });
  pagination.addEventListener('click', e => { const b=e.target.closest('[data-page]'); if(b){page=Number(b.dataset.page);render();window.scrollTo({top:250,behavior:'smooth'});} });
  $('backBtn').addEventListener('click',()=>{reader.classList.add('hidden');grid.classList.remove('hidden');pagination.classList.remove('hidden');status.textContent='';window.scrollTo({top:0,behavior:'smooth'});});
  search.addEventListener('input',()=>{page=1;render();}); category.addEventListener('change',()=>{page=1;render();});
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{view=b.dataset.view;page=1;document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===b));updateControls();render();}));
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('installBtn').classList.remove('hidden');});
  $('installBtn').addEventListener('click',async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$('installBtn').classList.add('hidden');});
  async function init(){
    try {
      const [p,pg] = await Promise.all([getJson('/data/posts-index.json'),getJson('/data/pages-index.json')]);
      if (!Array.isArray(p) || !Array.isArray(pg)) throw new Error('Archive indexes must both contain JSON arrays.');
      posts=p;pages=pg;refreshCategories();updateControls();render();
    } catch(e) { status.textContent=`Archive could not be loaded: ${e.message}. Run the Blogger sync build and redeploy.`; }
  }
  if ('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
  init();
})();
