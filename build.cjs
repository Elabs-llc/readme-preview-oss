const fs = require('node:fs');
const esbuild = require('esbuild');
fs.mkdirSync('dist', { recursive: true });
// VS Code provides its own API at runtime. Bundle everything else for offline use.
esbuild.buildSync({
  entryPoints: ['src/extension.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  external: ['vscode'],
  outfile: 'dist/extension.js',
  minify: true,
  legalComments: 'eof',
});
// The webview loads these scripts locally under its content security policy.
for (const path of ['mermaid/dist/mermaid.min.js', 'dompurify/dist/purify.min.js']) {
  fs.copyFileSync('node_modules/' + path, 'dist/' + path.split('/').pop());
}
for (const theme of ['dark', 'light']) {
  const css = [
    'github-markdown-css/github-markdown-' + theme + '.css',
    'highlight.js/styles/github' + (theme === 'dark' ? '-dark' : '') + '.css',
  ];
  fs.writeFileSync(
    'dist/' + theme + '.css',
    css.map((p) => fs.readFileSync('node_modules/' + p, 'utf8')).join('\n'),
  );
}
const notices = [];
for (const name of [
  'markdown-it',
  'highlight.js',
  'mermaid',
  'dompurify',
  'github-markdown-css',
  'linkify-it',
  'mdurl',
  'uc.micro',
  'punycode.js',
  'entities',
]) {
  const dir = 'node_modules/' + name;
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir).filter((f) => /^license/i.test(f))) {
    notices.push(name + '\n' + fs.readFileSync(dir + '/' + file, 'utf8'));
  }
}
fs.writeFileSync('dist/NOTICE.txt', notices.join('\n\n'));
