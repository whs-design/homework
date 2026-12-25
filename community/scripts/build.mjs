import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const file = path => new URL(path, root);
const graphSource = new URL(process.argv.includes('--staged-graph') ? './graph-source/' : '../public/', root);
const graphFiles = [
  'theme.css', 'standalone-theme.js', 'globe.css', 'globe-entry.js', 'globe.js', 'globe-data.js',
  'globe-scene.js', 'atlas-data.js', 'cross-case-data.js', 'cross-case-demo.js', 'book-study.js', 'ui.js', 'mark.svg', 'workspace.js', 'studio.css', 'comparison-dimensions.js'
];
const types = { js:'text/javascript', css:'text/css', html:'text/html', svg:'image/svg+xml' };
const asset = (name, body) => ({ type:types[name.split('.').at(-1)], body });

await Promise.all([mkdir(file('dist/server/'), {recursive:true}), mkdir(file('dist/.openai/'), {recursive:true})]);
const assets = Object.fromEntries(await Promise.all(Object.entries({
  '/':'index.html', '/app.css':'app.css', '/app.js':'app.js', '/graph/graph-frame.js':'graph-frame.js', '/research.js':'research.js'
}).map(async ([url,name]) => [url, asset(name,await readFile(file('worker/'+name),'utf8'))])));
for (const name of graphFiles) {
  assets['/graph/'+name] = asset(name, await readFile(new URL(name,graphSource),'utf8'));
}
const globe = (await readFile(new URL('globe.html',graphSource),'utf8'))
  .replace('<body>', '<body data-public-exhibition>')
  .replace(/\s*<header class="top">.*?<\/header>/, '')
  .replaceAll('"/mark.svg', '"./mark.svg')
  .replace('"/globe.css"', '"./globe.css"')
  .replace('<script defer src="./globe-entry.js"></script>', '<script defer src="./globe-entry.js"></script>\n  <script defer src="./graph-frame.js"></script>')
  .replace('KNOWLEDGE GLOBE', '长征主题图书研究')
  .replace('书籍视觉特征图谱', '长征主题图书知识图谱')
  .replace('>当前项目</button>', '>长征书目</button>')
  .replace('<button type="button" data-source="demo">模拟演示</button>', '')
  .replace('<label class="field-label" for="part">书籍部位</label><select id="part"></select>', '<label hidden for="part">书籍部位</label><select id="part" hidden></select>')
  .replace('href="./cover-study.html">真实封面比较 ↗', 'href="/#exhibition" target="_top">书目与封面对比');
assets['/graph/globe.html'] = asset('globe.html',globe);

// This directory contains only public web cover previews and their source references.
const coverDir = file('published-covers/');
const coverManifest = await readFile(new URL('manifest.json', coverDir), 'utf8')
  .catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '{}';
  });
const bookCovers = {};
for (const [code, { isbn, year, source, provider, kind }] of Object.entries(JSON.parse(coverManifest))) {
  if (!/^[A-Z]\d{2}$/.test(code) || !/^\d{13}$/.test(isbn) || !/^\d{4}$/.test(year)
    || new URL(source).protocol !== 'https:') throw new Error('Invalid public cover: ' + code);
  const path = '/covers/' + code + '.jpg';
  const bytes = await readFile(new URL(code + '.jpg', coverDir));
  if (bytes.length > 150_000 || bytes[0] !== 255 || bytes[1] !== 216) {
    throw new Error('Invalid public JPEG preview: ' + code);
  }
  assets[path] = { type: 'image/jpeg', binary: true, body: bytes.toString('base64') };
  bookCovers[code] = { path, isbn, year, source, provider, kind };
}

const auth = await readFile(file('worker/auth.js'), 'utf8');
const worker = await readFile(file('worker/index.js'), 'utf8');
const dimensions = await import(new URL('comparison-dimensions.js', graphSource));
await writeFile(file('dist/server/index.js'), 'const assets = ' + JSON.stringify(assets) +
  ';\nconst bookCovers = ' + JSON.stringify(bookCovers) +
  ';\nconst dimensionIds = new Set(' + JSON.stringify(dimensions.comparisonDimensions.map(d => d.id)) +
  ');\n' + auth + '\n' + worker);
await copyFile(file('.openai/hosting.json'), file('dist/.openai/hosting.json'));
