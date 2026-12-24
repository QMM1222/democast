import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const layout = (title, content) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>
<style>body{font:20px system-ui;max-width:760px;margin:60px auto;background:#f8fafc;color:#172033}nav{display:flex;gap:24px}main{padding:32px 0}label{display:block;margin:24px 0}input,select,button{font:inherit;padding:10px}a{color:#2459ae}</style>
<nav><a href="/docs">Documentation</a><a href="/catalog">Catalog</a><a href="/settings">Settings</a></nav><main>${content}</main></html>`;

export function startSite(port = 0) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (url.pathname === '/docs') return res.end(layout('Documentation', '<h1>Documentation</h1><p>Learn how to use a project.</p><a href="/docs/getting-started">Getting started</a>'));
    if (url.pathname === '/docs/getting-started') return res.end(layout('Getting started', '<h1>Getting started</h1><p>Install the project, configure it, and open your first workspace.</p>'));
    if (url.pathname === '/catalog') return res.end(layout('Catalog', `<h1>Catalog</h1><label>Search products <input id="query" placeholder="Search products"></label><button onclick="document.querySelector('#results').textContent=document.querySelector('#query').value.toLowerCase().includes('notebook')?'Notebook — available':'No matching products'">Search</button><section id="results" aria-live="polite">Enter a search term.</section>`));
    if (url.pathname === '/settings') return res.end(layout('Preferences', `<h1>Preferences</h1><label>Theme <select id="theme"><option value="light">Light</option><option value="dark">Dark</option></select></label><label><input id="email" type="checkbox" checked> Email updates</label><button onclick="document.querySelector('#result').textContent='Saved: '+document.querySelector('#theme').selectedOptions[0].textContent+'; email updates '+(document.querySelector('#email').checked?'on':'off')">Save preferences</button><p id="result" role="status"></p>`));
    res.statusCode = 404;
    res.end('Not found');
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await startSite(Number(process.env.PORT || 4173));
  console.log(`Demo site: http://127.0.0.1:${server.address().port}/docs`);
}
