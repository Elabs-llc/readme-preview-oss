// The webview owns presentation. Clipboard and filesystem operations go through VS Code.
const host = acquireVsCodeApi();
const $ = (q) => document.querySelector(q);
const main = $('main'),
  nav = $('nav');
let ignorePreviewUntil = 0,
  state,
  mode = host.getState()?.mode || 'Auto',
  renderRevision = 0,
  ignoreEditorUntil = 0,
  scrollTimer;
function setOutlineOpen(open) {
  nav.hidden = !open;
  $('#outline').setAttribute('aria-expanded', String(open));
}
$('#outline').onclick = () => setOutlineOpen(nav.hidden);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setOutlineOpen(false);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#outline')) setOutlineOpen(false);
  const hash = e.target.closest('a')?.getAttribute('href');
  if (hash?.startsWith('#')) {
    e.preventDefault();
    try {
      document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
    } catch {
      // Ignore malformed percent escapes in links.
    }
  }
});
function styles(dark) {
  return (
    (dark ? state.dark : state.light) +
    state.base +
    (dark
      ? ':root{--paper:#0d1117;--ink:#e6edf3;--edge:#30363d;--accent:#75d9c8}'
      : ':root{--paper:white;--ink:#1f2328;--edge:#e6eaef;--accent:#086958}') +
    state.css
  );
}
/** A newer edit may arrive while Mermaid is still creating SVG for the previous one. */
async function renderDocument() {
  const revision = ++renderRevision;
  const dark =
    mode === 'Dark' ||
    (mode === 'Auto' && /vscode-(dark|high-contrast(?!-light))/.test(document.body.className));
  $('#theme').textContent = styles(dark);
  $('#mode').textContent = mode;
  $('#name').textContent = state.title;
  const top = scrollY;
  main.innerHTML = DOMPurify.sanitize(state.html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input'],
  });
  buildOutline();
  await decorateCodeBlocks(revision, dark);
  if (revision !== renderRevision) return;
  $('#html').disabled = $('#pdf').disabled = false;
  scrollTo(0, top);
}

function buildOutline() {
  nav.replaceChildren();
  for (const h of main.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const link = document.createElement('a');
    link.href = '#' + h.id;
    link.textContent = h.textContent;
    link.style.paddingLeft = 8 + 12 * (Number(h.tagName[1]) - 1) + 'px';
    nav.append(link);
  }
  if (!nav.childElementCount) nav.textContent = 'No headings yet';
}

// Wait for diagrams before enabling export so snapshots never contain a partial render.
async function decorateCodeBlocks(revision, dark) {
  $('#html').disabled = $('#pdf').disabled = true;
  let index = 0;
  for (const pre of main.querySelectorAll('pre')) {
    const code = pre.querySelector('code');
    if (!code) continue;
    if (code.classList.contains('language-mermaid')) {
      try {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: dark ? 'dark' : 'default',
          suppressErrorRendering: true,
          flowchart: { htmlLabels: false },
        });
        const { svg } = await mermaid.render('graph' + revision + 'x' + ++index, code.textContent);
        if (revision !== renderRevision) return;
        const diagram = document.createElement('div');
        diagram.className = 'diagram';
        diagram.dataset.line = pre.dataset.line;
        diagram.innerHTML = DOMPurify.sanitize(svg, {
          USE_PROFILES: { svg: true, svgFilters: true, html: true },
          FORBID_TAGS: ['script', 'iframe'],
        });
        pre.replaceWith(diagram);
        continue;
      } catch {
        pre.title = 'Check Mermaid syntax';
      }
    }
    const copyButton = document.createElement('button');
    copyButton.textContent = 'Copy';
    copyButton.onclick = () => {
      host.postMessage({ type: 'copy', text: code.textContent });
      copyButton.textContent = 'Copied';
      setTimeout(() => (copyButton.textContent = 'Copy'), 1400);
    };
    pre.append(copyButton);
  }
}
$('#mode').onclick = () => {
  mode = { Auto: 'Light', Light: 'Dark', Dark: 'Auto' }[mode];
  host.setState({ mode });
  renderDocument();
};
for (const format of ['html', 'pdf'])
  $('#' + format).onclick = () => {
    // Strip interactive controls from a clone, keeping the live preview intact.
    const article = main.cloneNode(true);
    article.querySelectorAll('button').forEach((b) => b.remove());
    const title = document.createElement('title');
    title.textContent = state.title;
    const css = format === 'pdf' ? styles(false) : $('#theme').textContent;
    host.postMessage({
      type: 'export',
      pdf: format === 'pdf',
      html:
        title.outerHTML +
        '<style>' +
        css.replace(/<\\?\/style/gi, '') +
        '</style>' +
        article.outerHTML,
    });
  };
function anchors() {
  return [...main.querySelectorAll(':scope > [data-line]')].map((el) => ({
    line: +el.dataset.line,
    y: el.getBoundingClientRect().top + scrollY - 60,
  }));
}
/** Estimate a position between adjacent blocks in either source lines or preview pixels. */
function interpolate(points, key, out, x) {
  if (!points.length) return 0;
  const index = points.findIndex((p) => p[key] > x);
  if (index < 0) return points.at(-1)[out];
  if (!index) return points[0][out];
  const a = points[index - 1],
    b = points[index];
  return a[out] + ((b[out] - a[out]) * (x - a[key])) / (b[key] - a[key]);
}
// Ignore scroll events caused by the other pane to avoid a feedback loop.
window.addEventListener('message', ({ data }) => {
  if (data.type === 'render') {
    state = data;
    renderDocument();
  }
  if (data.type === 'scroll' && state?.sync && Date.now() > ignoreEditorUntil) {
    clearTimeout(scrollTimer);
    ignorePreviewUntil = Date.now() + 70;
    scrollTo(0, data.line === 0 ? 0 : interpolate(anchors(), 'line', 'y', data.line));
  }
});
window.addEventListener('scroll', () => {
  if (!state?.sync || Date.now() < ignorePreviewUntil) return;
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    ignoreEditorUntil = Date.now() + 180;
    host.postMessage({
      type: 'line',
      line: scrollY === 0 ? 0 : Math.round(interpolate(anchors(), 'y', 'line', scrollY)),
    });
  }, 90);
});
host.postMessage({ type: 'ready' });
