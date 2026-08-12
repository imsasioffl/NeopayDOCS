<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>jsonterm — JSON Viewer</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>{}</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
  :root{
    --bg:        #0a0d12;
    --panel:     #10151c;
    --panel-2:   #141a22;
    --border:    #232b36;
    --border-lt: #2c3644;
    --text:      #d7dde5;
    --text-dim:  #7c8898;
    --text-faint:#4b5563;
    --amber:     #e3b341;
    --green:     #7ee787;
    --blue:      #79c0ff;
    --purple:    #d2a8ff;
    --red:       #ff7b72;
    --cursor:    #f0883e;
    --sel:       rgba(240,136,62,0.18);
    --radius:    3px;
    --mono:      'JetBrains Mono', 'IBM Plex Mono', ui-monospace, monospace;
  }
  *{box-sizing:border-box;}
  html,body{height:100%;}
  body{
    margin:0;
    background:var(--bg);
    color:var(--text);
    font-family:var(--mono);
    font-size:13.5px;
    display:flex;
    flex-direction:column;
    overflow:hidden;
  }
  ::selection{ background:var(--sel); color:var(--amber); }

  /* ---------- top bar ---------- */
  #topbar{
    display:flex;
    align-items:center;
    gap:10px;
    padding:10px 14px;
    background:var(--panel);
    border-bottom:1px solid var(--border);
    flex-wrap:wrap;
  }
  .brand{
    display:flex;
    align-items:center;
    gap:8px;
    font-weight:700;
    letter-spacing:0.3px;
    color:var(--text);
    margin-right:6px;
    white-space:nowrap;
  }
  .brand .glyph{
    color:var(--bg);
    background:var(--amber);
    border-radius:3px;
    padding:1px 5px;
    font-weight:700;
  }
  .brand .dim{ color:var(--text-faint); font-weight:400; }

  .divider{ width:1px; align-self:stretch; background:var(--border-lt); margin:0 2px; }

  button, .btn{
    font-family:var(--mono);
    font-size:12px;
    background:var(--panel-2);
    color:var(--text-dim);
    border:1px solid var(--border-lt);
    border-radius:var(--radius);
    padding:6px 10px;
    cursor:pointer;
    display:inline-flex;
    align-items:center;
    gap:6px;
    white-space:nowrap;
    transition:border-color .12s, color .12s, background .12s;
  }
  button:hover{ border-color:var(--amber); color:var(--text); }
  button:active{ transform:translateY(1px); }
  button:focus-visible, input:focus-visible, textarea:focus-visible{
    outline:2px solid var(--amber); outline-offset:1px;
  }
  button.primary{ background:var(--amber); color:#1b1206; border-color:var(--amber); font-weight:600; }
  button.primary:hover{ filter:brightness(1.08); color:#1b1206; }
  button.ghost{ background:transparent; }
  button:disabled{ opacity:.35; cursor:not-allowed; }

  input[type=text]{
    font-family:var(--mono);
    font-size:12.5px;
    background:var(--bg);
    color:var(--text);
    border:1px solid var(--border-lt);
    border-radius:var(--radius);
    padding:6px 9px;
  }
  input[type=text]::placeholder{ color:var(--text-faint); }

  #urlInput{ width:220px; }
  #searchWrap{ position:relative; display:flex; align-items:center; }
  #searchInput{ width:190px; padding-right:56px; }
  #searchCount{
    position:absolute; right:8px; font-size:11px; color:var(--text-faint); pointer-events:none;
  }
  #fileLabel{ position:relative; overflow:hidden; }
  #fileInput{ position:absolute; inset:0; opacity:0; cursor:pointer; }

  .spacer{ flex:1; }

  /* ---------- main layout ---------- */
  #main{ flex:1; min-height:0; display:flex; }

  #dropzone{
    flex:1;
    display:flex; flex-direction:column;
    align-items:center; justify-content:center;
    gap:14px;
    color:var(--text-faint);
    padding:40px;
    text-align:center;
  }
  #dropzone.hidden{ display:none; }
  #dropzone .big{
    font-size:15px; color:var(--text-dim);
    max-width:420px; line-height:1.6;
  }
  #dropzone .big b{ color:var(--amber); font-weight:600; }
  #dropzone kbd{
    background:var(--panel-2); border:1px solid var(--border-lt); border-radius:3px;
    padding:1px 6px; color:var(--text); font-size:11px;
  }
  #pasteArea{
    width:min(560px,80vw); height:140px;
    background:var(--panel); color:var(--text);
    border:1px dashed var(--border-lt); border-radius:6px;
    padding:12px; font-family:var(--mono); font-size:12.5px; resize:vertical;
  }
  #pasteArea:focus-visible{ border-style:solid; }
  .cursor-blink{
    display:inline-block; width:8px; height:16px; background:var(--cursor);
    animation:blink 1s steps(1) infinite; vertical-align:middle; margin-left:3px;
  }
  @keyframes blink{ 50%{ opacity:0; } }

  #viewerWrap{ flex:1; min-width:0; display:flex; flex-direction:column; }
  #viewerWrap.hidden{ display:none; }

  #treeScroll{
    flex:1; overflow:auto; padding:14px 10px 40px 6px;
  }
  #treeScroll:focus-visible{ outline:none; }

  #errorBox{
    margin:14px; padding:12px 14px;
    background:rgba(255,123,114,0.08); border:1px solid rgba(255,123,114,0.35);
    border-radius:6px; color:var(--red); font-size:12.5px; line-height:1.6;
    white-space:pre-wrap;
  }
  #errorBox.hidden{ display:none; }

  /* ---------- tree ---------- */
  .node{ position:relative; }
  .row{
    display:flex; align-items:flex-start;
    padding:1px 4px; border-radius:3px;
    line-height:1.65;
    white-space:pre;
  }
  .row:hover{ background:rgba(255,255,255,0.025); }
  .row.match{ background:var(--sel); }
  .children{
    margin-left:18px;
    border-left:1px solid var(--border);
    padding-left:0;
  }
  .toggle{
    display:inline-flex; align-items:center; justify-content:center;
    width:14px; height:20px; flex:none;
    cursor:pointer; color:var(--text-faint); user-select:none;
    font-size:10px;
  }
  .toggle:hover{ color:var(--amber); }
  .toggle.leaf{ visibility:hidden; }
  .key{ color:var(--purple); }
  .colon{ color:var(--text-faint); margin:0 6px 0 1px; }
  .punc{ color:var(--text-faint); }
  .str{ color:var(--green); }
  .num{ color:var(--blue); }
  .bool{ color:var(--amber); }
  .null{ color:var(--text-faint); font-style:italic; }
  .meta{ color:var(--text-faint); margin-left:8px; font-size:11.5px; }
  .idx{ color:var(--text-faint); }
  mark{
    background:var(--amber); color:#1b1206; border-radius:2px; padding:0 1px;
  }
  .copy-icon{
    visibility:hidden; margin-left:8px; color:var(--text-faint); cursor:pointer; font-size:11px;
  }
  .row:hover .copy-icon{ visibility:visible; }
  .copy-icon:hover{ color:var(--amber); }

  /* ---------- status bar ---------- */
  #statusbar{
    display:flex; align-items:center; gap:16px;
    padding:5px 14px;
    background:var(--amber); color:#1b1206;
    font-size:11.5px; font-weight:600;
    border-top:1px solid var(--border);
  }
  #statusbar.error{ background:var(--red); }
  #statusbar span{ display:flex; align-items:center; gap:5px; white-space:nowrap; }
  #statusbar .sep{ opacity:.4; }
  #statusMsg{ overflow:hidden; text-overflow:ellipsis; }

  ::-webkit-scrollbar{ width:11px; height:11px; }
  ::-webkit-scrollbar-track{ background:var(--bg); }
  ::-webkit-scrollbar-thumb{ background:var(--border-lt); border-radius:6px; border:3px solid var(--bg); }
  ::-webkit-scrollbar-thumb:hover{ background:var(--text-faint); }

  @media (max-width: 720px){
    #urlInput, #searchInput{ width:120px; }
    .brand .dim{ display:none; }
  }
</style>
</head>
<body>

<div id="topbar">
  <div class="brand"><span class="glyph">{ }</span>jsonterm <span class="dim">— json viewer</span></div>
  <div class="divider"></div>

  <label id="fileLabel" class="btn" title="Open a .json file">
    ⇪ Open file
    <input type="file" id="fileInput" accept=".json,application/json,text/plain">
  </label>

  <button id="pasteBtn" title="Paste raw JSON text">✎ Paste</button>

  <input type="text" id="urlInput" placeholder="load from URL…" />
  <button id="urlBtn" title="Fetch JSON from a URL">↓ Load</button>

  <div class="divider"></div>

  <button id="expandAllBtn" disabled>Expand all</button>
  <button id="collapseAllBtn" disabled>Collapse all</button>

  <div class="divider"></div>

  <div id="searchWrap">
    <input type="text" id="searchInput" placeholder="search keys / values…  ( / )" disabled />
    <span id="searchCount"></span>
  </div>

  <div class="spacer"></div>

  <button id="formatBtn" class="ghost" disabled title="Copy pretty-printed JSON">Copy formatted</button>
  <button id="minifyBtn" class="ghost" disabled title="Copy minified JSON">Copy minified</button>
  <button id="clearBtn" class="ghost" disabled>Clear</button>
</div>

<div id="main">
  <div id="dropzone">
    <div class="big">
      Drop a <b>.json</b> file anywhere, click <b>Open file</b>, <b>Paste</b> raw text, or load one from a <b>URL</b>.<span class="cursor-blink"></span>
    </div>
    <textarea id="pasteArea" placeholder='{ "paste": "your json here", "then": "press Cmd/Ctrl + Enter" }' style="display:none;"></textarea>
  </div>

  <div id="viewerWrap" class="hidden">
    <div id="errorBox" class="hidden"></div>
    <div id="treeScroll" tabindex="0"></div>
  </div>
</div>

<div id="statusbar">
  <span id="statusMsg">No JSON loaded</span>
  <span class="sep">|</span>
  <span id="statusSize"></span>
  <span id="statusNodes"></span>
  <span id="statusDepth"></span>
  <span class="spacer"></span>
  <span id="statusHint">/ search · esc clear · click ▸ to expand</span>
</div>

<script>
(function(){
  "use strict";

  const dropzone   = document.getElementById('dropzone');
  const pasteArea  = document.getElementById('pasteArea');
  const viewerWrap = document.getElementById('viewerWrap');
  const treeScroll = document.getElementById('treeScroll');
  const errorBox   = document.getElementById('errorBox');
  const fileInput  = document.getElementById('fileInput');
  const pasteBtn   = document.getElementById('pasteBtn');
  const urlInput   = document.getElementById('urlInput');
  const urlBtn     = document.getElementById('urlBtn');
  const expandAllBtn   = document.getElementById('expandAllBtn');
  const collapseAllBtn = document.getElementById('collapseAllBtn');
  const searchInput = document.getElementById('searchInput');
  const searchCount = document.getElementById('searchCount');
  const formatBtn  = document.getElementById('formatBtn');
  const minifyBtn  = document.getElementById('minifyBtn');
  const clearBtn   = document.getElementById('clearBtn');
  const statusbar  = document.getElementById('statusbar');
  const statusMsg  = document.getElementById('statusMsg');
  const statusSize = document.getElementById('statusSize');
  const statusNodes= document.getElementById('statusNodes');
  const statusDepth= document.getElementById('statusDepth');

  let currentData = null;
  let currentRaw  = "";
  let nodeCount = 0;
  let maxDepth  = 0;
  let allToggles = [];
  let matches = [];
  let matchIdx = -1;

  // ---------- helpers ----------
  function bytesToSize(bytes){
    if(bytes < 1024) return bytes + ' B';
    if(bytes < 1048576) return (bytes/1024).toFixed(1) + ' KB';
    return (bytes/1048576).toFixed(2) + ' MB';
  }

  function escapeHtml(s){
    return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function setStatus(msg, isError){
    statusMsg.textContent = msg;
    statusbar.classList.toggle('error', !!isError);
  }

  function typeLabel(v){
    if(v === null) return 'null';
    if(Array.isArray(v)) return 'array';
    return typeof v;
  }

  // ---------- load paths ----------
  fileInput.addEventListener('change', e => {
    const f = e.target.files[0];
    if(!f) return;
    const reader = new FileReader();
    reader.onload = () => tryLoad(reader.result, f.name);
    reader.onerror = () => setStatus('Could not read file', true);
    reader.readAsText(f);
  });

  pasteBtn.addEventListener('click', () => {
    pasteArea.style.display = pasteArea.style.display === 'none' ? 'block' : 'none';
    if(pasteArea.style.display === 'block'){ pasteArea.focus(); }
  });

  pasteArea.addEventListener('keydown', e => {
    if((e.metaKey || e.ctrlKey) && e.key === 'Enter'){
      tryLoad(pasteArea.value, 'pasted.json');
    }
  });

  urlBtn.addEventListener('click', loadFromUrl);
  urlInput.addEventListener('keydown', e => { if(e.key === 'Enter') loadFromUrl(); });

  function loadFromUrl(){
    const url = urlInput.value.trim();
    if(!url) return;
    setStatus('Fetching ' + url + ' …');
    fetch(url).then(r => {
      if(!r.ok) throw new Error('HTTP ' + r.status + ' ' + r.statusText);
      return r.text();
    }).then(text => tryLoad(text, url))
      .catch(err => setStatus('Fetch failed: ' + err.message + ' (CORS or network — try Open file / Paste instead)', true));
  }

  ['dragover','dragenter'].forEach(evt => {
    document.addEventListener(evt, e => { e.preventDefault(); });
  });
  document.addEventListener('drop', e => {
    e.preventDefault();
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if(!f) return;
    const reader = new FileReader();
    reader.onload = () => tryLoad(reader.result, f.name);
    reader.readAsText(f);
  });

  clearBtn.addEventListener('click', reset);

  function reset(){
    currentData = null; currentRaw = "";
    dropzone.classList.remove('hidden');
    viewerWrap.classList.add('hidden');
    treeScroll.innerHTML = '';
    errorBox.classList.add('hidden');
    pasteArea.value = '';
    urlInput.value = '';
    [expandAllBtn, collapseAllBtn, formatBtn, minifyBtn, clearBtn].forEach(b => b.disabled = true);
    searchInput.disabled = true;
    searchInput.value = '';
    searchCount.textContent = '';
    statusSize.textContent = ''; statusNodes.textContent = ''; statusDepth.textContent = '';
    setStatus('No JSON loaded', false);
  }

  // ---------- parse + render ----------
  function tryLoad(text, label){
    currentRaw = text;
    let data;
    try{
      data = JSON.parse(text);
    }catch(err){
      showParseError(text, err);
      return;
    }
    currentData = data;
    render(data, label);
  }

  function showParseError(text, err){
    dropzone.classList.add('hidden');
    viewerWrap.classList.remove('hidden');
    treeScroll.innerHTML = '';
    errorBox.classList.remove('hidden');

    let detail = err.message;
    let posInfo = '';
    const m = /position (\d+)/.exec(err.message);
    if(m){
      const pos = parseInt(m[1],10);
      const before = text.slice(0, pos);
      const line = before.split('\n').length;
      const col = pos - before.lastIndexOf('\n');
      const snippetStart = Math.max(0, pos - 30);
      const snippet = text.slice(snippetStart, pos + 30).replace(/\n/g,'⏎');
      posInfo = '\n\nLine ' + line + ', column ' + col + '\n…' + snippet + '…';
    }
    errorBox.textContent = '✕ Invalid JSON — ' + detail + posInfo;
    setStatus('Parse error', true);
    [expandAllBtn, collapseAllBtn, formatBtn, minifyBtn].forEach(b => b.disabled = true);
    clearBtn.disabled = false;
    searchInput.disabled = true;
    statusSize.textContent = bytesToSize(new Blob([text]).size);
    statusNodes.textContent = ''; statusDepth.textContent = '';
  }

  function render(data, label){
    dropzone.classList.add('hidden');
    viewerWrap.classList.remove('hidden');
    errorBox.classList.add('hidden');
    treeScroll.innerHTML = '';
    nodeCount = 0; maxDepth = 0; allToggles = [];

    const root = buildNode('root', data, 0, true);
    treeScroll.appendChild(root);

    [expandAllBtn, collapseAllBtn, formatBtn, minifyBtn, clearBtn].forEach(b => b.disabled = false);
    searchInput.disabled = false;

    const size = bytesToSize(new Blob([currentRaw]).size);
    statusSize.textContent = '⛁ ' + size;
    statusNodes.textContent = '◆ ' + nodeCount.toLocaleString() + ' nodes';
    statusDepth.textContent = '⇕ depth ' + maxDepth;
    setStatus((label ? label + ' — ' : '') + 'parsed OK', false);
  }

  function valueSpan(v){
    const t = typeof v;
    if(v === null) return '<span class="null">null</span>';
    if(t === 'string') return '<span class="str">"' + escapeHtml(v) + '"</span>';
    if(t === 'number') return '<span class="num">' + v + '</span>';
    if(t === 'boolean') return '<span class="bool">' + v + '</span>';
    return '';
  }

  // builds a DOM node for a key/value pair (or root) at given depth
  function buildNode(key, value, depth, isRoot){
    nodeCount++;
    if(depth > maxDepth) maxDepth = depth;

    const wrap = document.createElement('div');
    wrap.className = 'node';

    const row = document.createElement('div');
    row.className = 'row';

    const isContainer = value !== null && typeof value === 'object';
    const isArray = Array.isArray(value);

    const toggle = document.createElement('span');
    toggle.className = 'toggle' + (isContainer ? '' : ' leaf');
    toggle.textContent = isContainer ? '▾' : '·';
    row.appendChild(toggle);

    if(!isRoot){
      const keySpan = document.createElement('span');
      keySpan.className = isArray === undefined ? '' : '';
      if(key !== null){
        keySpan.innerHTML = (typeof key === 'number')
          ? '<span class="idx">' + key + '</span>'
          : '<span class="key">"' + escapeHtml(String(key)) + '"</span>';
        row.appendChild(keySpan);
        const colon = document.createElement('span');
        colon.className = 'colon'; colon.textContent = ':';
        row.appendChild(colon);
      }
    }

    const valSlot = document.createElement('span');

    let childrenContainer = null;

    if(isContainer){
      const entries = isArray ? value.map((v,i)=>[i,v]) : Object.entries(value);
      const bracketOpen = isArray ? '[' : '{';
      const bracketClose = isArray ? ']' : '}';

      const openSpan = document.createElement('span');
      openSpan.className = 'punc';
      openSpan.textContent = bracketOpen;
      valSlot.appendChild(openSpan);

      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = entries.length + (isArray ? (entries.length===1?' item':' items') : (entries.length===1?' key':' keys'));
      valSlot.appendChild(meta);

      row.appendChild(valSlot);

      const copyIcon = document.createElement('span');
      copyIcon.className = 'copy-icon';
      copyIcon.textContent = '⧉ copy';
      copyIcon.title = 'Copy this subtree as JSON';
      copyIcon.addEventListener('click', (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(JSON.stringify(value, null, 2));
        flash(copyIcon, '✓ copied');
      });
      row.appendChild(copyIcon);

      wrap.appendChild(row);

      childrenContainer = document.createElement('div');
      childrenContainer.className = 'children';

      entries.forEach(([k,v]) => {
        childrenContainer.appendChild(buildNode(k, v, depth+1, false));
      });

      const closeRow = document.createElement('div');
      closeRow.className = 'row';
      const pad = document.createElement('span');
      pad.className = 'toggle leaf';
      closeRow.appendChild(pad);
      const closeSpan = document.createElement('span');
      closeSpan.className = 'punc';
      closeSpan.textContent = bracketClose;
      closeRow.appendChild(closeSpan);
      childrenContainer.appendChild(closeRow);

      wrap.appendChild(childrenContainer);

      let collapsed = depth >= 3; // auto-collapse deep nodes for readability
      function setCollapsed(c){
        collapsed = c;
        childrenContainer.style.display = c ? 'none' : '';
        toggle.textContent = c ? '▸' : '▾';
        meta.style.display = c ? 'inline' : 'none';
        if(c){
          openSpan.textContent = bracketOpen;
          openSpan.nextSibling; // meta already shown
          const ghost = closeRow.querySelector('.punc');
          // show inline closing bracket hint when collapsed
          openSpan.dataset.collapsedHint = '1';
        }
      }
      setCollapsed(collapsed);
      toggle.addEventListener('click', () => setCollapsed(!collapsed));
      row.addEventListener('dblclick', () => setCollapsed(!collapsed));

      allToggles.push(setCollapsed);
    } else {
      valSlot.innerHTML = valueSpan(value);
      row.appendChild(valSlot);

      const copyIcon = document.createElement('span');
      copyIcon.className = 'copy-icon';
      copyIcon.textContent = '⧉ copy';
      copyIcon.title = 'Copy this value';
      copyIcon.addEventListener('click', (e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(typeof value === 'string' ? value : JSON.stringify(value));
        flash(copyIcon, '✓ copied');
      });
      row.appendChild(copyIcon);

      wrap.appendChild(row);
    }

    wrap.dataset.searchable = (isRoot ? '' : String(key)) + ' ' + (isContainer ? '' : String(value));
    wrap._row = row;

    return wrap;
  }

  function flash(el, text){
    const orig = el.textContent;
    el.textContent = text;
    setTimeout(() => { el.textContent = orig; }, 900);
  }

  // ---------- expand / collapse all ----------
  expandAllBtn.addEventListener('click', () => allToggles.forEach(fn => fn(false)));
  collapseAllBtn.addEventListener('click', () => allToggles.forEach(fn => fn(true)));

  // ---------- copy formatted / minified ----------
  formatBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(JSON.stringify(currentData, null, 2));
    flash(formatBtn, '✓ copied');
  });
  minifyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(JSON.stringify(currentData));
    flash(minifyBtn, '✓ copied');
  });

  // ---------- search ----------
  document.addEventListener('keydown', e => {
    if(e.key === '/' && document.activeElement !== searchInput && document.activeElement !== pasteArea && document.activeElement !== urlInput){
      e.preventDefault();
      searchInput.focus();
    }
    if(e.key === 'Escape' && document.activeElement === searchInput){
      searchInput.value = '';
      runSearch();
      searchInput.blur();
    }
  });

  let searchDebounce;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(runSearch, 120);
  });

  function clearHighlights(){
    treeScroll.querySelectorAll('mark').forEach(m => {
      const parent = m.parentNode;
      parent.replaceChild(document.createTextNode(m.textContent), m);
      parent.normalize();
    });
    treeScroll.querySelectorAll('.row.match').forEach(r => r.classList.remove('match'));
  }

  function runSearch(){
    clearHighlights();
    const q = searchInput.value.trim().toLowerCase();
    matches = [];
    matchIdx = -1;

    if(!q){
      searchCount.textContent = '';
      return;
    }

    const nodes = treeScroll.querySelectorAll('.node');
    nodes.forEach(node => {
      const hay = (node.dataset.searchable || '').toLowerCase();
      if(hay.includes(q)){
        matches.push(node);
        node._row.classList.add('match');
        // expand ancestors
        let p = node.parentElement;
        while(p && p !== treeScroll){
          if(p.classList && p.classList.contains('children')){
            p.style.display = '';
            const parentNode = p.previousSibling ? null : null;
          }
          p = p.parentElement;
        }
        // fix toggle icons for expanded ancestors
        let anc = node.parentElement;
        while(anc && anc !== treeScroll){
          if(anc.classList.contains('node')){
            const t = anc._row.querySelector('.toggle');
            if(t && t.textContent === '▸') t.textContent = '▾';
            const m = anc._row.querySelector('.meta');
            if(m) m.style.display = 'none';
            const kids = anc.querySelector(':scope > .children');
            if(kids) kids.style.display = '';
          }
          anc = anc.parentElement;
        }
      }
    });

    searchCount.textContent = matches.length ? ('1 / ' + matches.length) : '0 / 0';
    if(matches.length){
      matchIdx = 0;
      matches[0].scrollIntoView({block:'center'});
    }
  }

  searchInput.addEventListener('keydown', e => {
    if(e.key === 'Enter' && matches.length){
      matchIdx = (matchIdx + (e.shiftKey ? -1 : 1) + matches.length) % matches.length;
      matches[matchIdx].scrollIntoView({block:'center'});
      searchCount.textContent = (matchIdx+1) + ' / ' + matches.length;
    }
  });

  // ---------- boot with a sample so the tool isn't empty on first load ----------
  const sample = {
    "welcome": "jsonterm",
    "tip": "Open a file, paste text, or load a URL to replace this sample",
    "shortcuts": { "search": "/", "toggleNode": "click ▸/▾", "loadPasted": "Cmd/Ctrl + Enter in the paste box" },
    "features": ["collapsible tree", "search & highlight", "copy subtree / value", "format & minify export"],
    "sample_types": { "string": "hello", "number": 42, "float": 3.14159, "bool": true, "nothing": null, "nested": { "a": [1,2,3], "b": { "deep": { "deeper": "still here" } } } }
  };
  tryLoad(JSON.stringify(sample, null, 2), 'sample.json');

})();
</script>
</body>
</html>
