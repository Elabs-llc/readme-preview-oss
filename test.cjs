const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const Module = require('node:module');
let open, receive, page, change, clipboard, saved;
// Simulate the editor API while running the actual bundled extension and webview.
const stub = () => ({ dispose() {} });
let source = [
  '# Welcome',
  '# Welcome',
  '[jump](#welcome)',
  '<script>alert(1)</script>',
  '![test](media/preview.svg)',
  '![external](https://example.org/x.png)',
  '- [x] test',
  '',
  '|a|b|',
  '|-|-|',
  '|1|2|',
  '',
  '~~~js',
  'const x = 1',
  '~~~',
  '',
  '~~~mermaid',
  'graph LR',
  'A --> B',
  '~~~',
].join('\n');
const document = {
  languageId: 'markdown',
  uri: { scheme: 'file', path: '/demo.md', with: () => ({}) },
  fileName: path.resolve('demo.md'),
  getText: () => source,
};
const webview = {
  asWebviewUri: pathToFileURL,
  onDidReceiveMessage: (f) => {
    receive = f;
  },
  postMessage: (data) => page.evaluate((data) => window.postMessage(data, '*'), data),
};
const vscode = {
  commands: {
    registerCommand: (c, f) => {
      open = f;
    },
  },
  ViewColumn: { Beside: 2 },
  Uri: { joinPath: path.join },
  workspace: {
    asRelativePath: () => 'demo.md',
    getWorkspaceFolder: () => undefined,
    onDidChangeTextDocument: (f) => {
      change = f;
    },
    onDidChangeConfiguration: stub,
    getConfiguration: () => ({ get: (k, d) => d }),
    fs: {
      writeFile: (t, b) => {
        saved = b;
      },
    },
  },
  env: {
    clipboard: {
      writeText: (t) => {
        clipboard = t;
      },
    },
  },
  window: {
    activeTextEditor: { document },
    createWebviewPanel: () => ({ webview, onDidDispose: stub }),
    onDidChangeActiveColorTheme: stub,
    onDidChangeTextEditorVisibleRanges: stub,
    showSaveDialog: () => ({ fsPath: 'test', toString: () => 'test' }),
    showInformationMessage: stub,
    showErrorMessage: (m) => {
      throw Error(m);
    },
  },
};
const load = Module._load;
Module._load = function (id, ...args) {
  return id === 'vscode' ? vscode : load.call(this, id, ...args);
};
require('./dist/extension.js').activate({
  subscriptions: [],
  extensionUri: __dirname,
  asAbsolutePath: path.resolve.bind(null, __dirname),
});
Module._load = load;
open();
async function test() {
  const file = path.resolve('dist/test.html');
  fs.writeFileSync(file, webview.html.replace('undefined', 'file:'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', console.error);
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text());
    });
    await page.exposeFunction('post', (msg) => receive(msg));
    await page.addInitScript(
      () =>
        (window.acquireVsCodeApi = () => ({
          getState: () => null,
          setState: () => {},
          postMessage: window.post,
        })),
    );
    await page.goto(pathToFileURL(file).href);
    await page.waitForSelector('.diagram svg');
    for (const q of ['#welcome-1', 'table', 'pre .hljs-keyword', 'img[src^="data:"]'])
      assert.equal(await page.locator(q).count(), 1, q);
    assert.equal(await page.locator('main script,img[src^="http"]').count(), 0);
    await page.click('pre button');
    await page.waitForTimeout(100);
    assert.equal(clipboard.trim(), 'const x = 1');
    await page.click('#outline');
    assert.equal(await page.locator('nav a').count(), 2);
    await page.click('#mode');
    await page.click('#html');
    await page.waitForTimeout(200);
    assert.match(saved.toString(), /<svg/);
    assert.doesNotMatch(saved.toString(), /<script|<button/);
    saved = null;
    // Exercise the real browser print path, with the save dialog redirected to memory.
    await page.click('#pdf');
    for (let i = 0; i < 150 && !saved; i++) await page.waitForTimeout(200);
    assert.equal(saved?.toString('ascii', 0, 4), '%PDF');
    source = '# Updated';
    change({ document });
    await page.waitForSelector('#updated');
    console.log('Preview, diagrams, clipboard, HTML, PDF and live updates passed.');
  } finally {
    await browser.close();
    fs.unlinkSync(file);
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
