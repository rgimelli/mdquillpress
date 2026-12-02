// DOM helpers shared by the preview frame and the export window.

export const sanitizeConfig = {
  ADD_ATTR: ['data-line', 'target', 'checked', 'disabled'],
  ADD_TAGS: ['eq', 'eqn'],                       // markdown-it-texmath wrappers
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'base', 'meta', 'link'],
};

let mermaidReady = false;
const svgCache = new Map();

/** Renders `pre.mermaid` blocks; returns the number of diagrams that failed. */
export async function renderMermaid(root, { dark = false } = {}) {
  const blocks = [...root.querySelectorAll('pre.mermaid')];
  if (!blocks.length || !window.mermaid) return 0;
  if (!mermaidReady || mermaidReady !== (dark ? 'dark' : 'default')) {
    window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'default',
                                fontFamily: 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif' });
    mermaidReady = dark ? 'dark' : 'default';
    svgCache.clear();
  }
  let failed = 0;
  let n = 0;
  for (const pre of blocks) {
    const src = pre.textContent;
    const fig = document.createElement('div');
    fig.className = 'mermaid-diagram';
    if (pre.dataset.line) fig.dataset.line = pre.dataset.line;
    try {
      let svg = svgCache.get(src);
      if (!svg) {
        ({ svg } = await window.mermaid.render(`qp-mmd-${Date.now()}-${n++}`, src));
        svgCache.set(src, svg);
      }
      fig.innerHTML = svg;
    } catch (e) {
      failed++;
      fig.className = 'mermaid-error';
      fig.textContent = `Mermaid: ${String(e?.message || e).split('\n')[0]}`;
    }
    pre.replaceWith(fig);
  }
  if (svgCache.size > 200) svgCache.clear();
  return failed;
}

export function waitForImages(root, timeout = 15000) {
  const imgs = [...root.querySelectorAll('img')].filter((i) => !i.complete);
  if (!imgs.length) return Promise.resolve();
  return Promise.race([
    Promise.all(imgs.map((i) => new Promise((r) => { i.onload = r; i.onerror = r; }))),
    new Promise((r) => setTimeout(r, timeout)),
  ]);
}
