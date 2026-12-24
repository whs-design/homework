import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const file = (path) => new URL(path, root);
await mkdir(file('dist/server/'), { recursive: true });
await mkdir(file('dist/.openai/'), { recursive: true });
const names = { html: 'index.html', css: 'app.css', js: 'app.js' };
const assets = Object.fromEntries(await Promise.all(Object.entries(names).map(async ([key, name]) =>
  [key, await readFile(file('worker/' + name), 'utf8')]
)));
const auth = await readFile(file('worker/auth.js'), 'utf8');
const worker = await readFile(file('worker/index.js'), 'utf8');
await writeFile(file('dist/server/index.js'), 'const assets = ' + JSON.stringify(assets) + ';\n' + auth + '\n' + worker);
await copyFile(file('.openai/hosting.json'), file('dist/.openai/hosting.json'));
