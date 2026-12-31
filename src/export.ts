import * as vscode from 'vscode';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';

import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** Print with an isolated profile to keep the user’s running browser session separate. */
async function printPdf(html: string) {
  const browser = [
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap((k) =>
      ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map((p) =>
        join(process.env[k] || '', p),
      ),
    ),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => isAbsolute(p) && existsSync(p));
  if (!browser) throw Error('PDF export requires Chrome or Edge.');
  const temp = await mkdtemp(join(tmpdir(), 'readme-'));
  try {
    const file = join(temp, 'document.html'),
      out = join(temp, 'document.pdf');
    await writeFile(file, html);
    await promisify(execFile)(
      browser,
      [
        '--headless',
        '--disable-extensions',
        '--no-first-run',
        '--no-pdf-header-footer',
        '--user-data-dir=' + temp,
        '--print-to-pdf=' + out,
        pathToFileURL(file).href,
      ],
      { windowsHide: true, timeout: 60000 },
    );
    return await readFile(out);
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Ask for a destination before starting a potentially expensive PDF conversion. */
export async function savePreview(doc: vscode.TextDocument, snapshot: string, asPdf: boolean) {
  const ext = asPdf ? 'pdf' : 'html';
  const target = await vscode.window.showSaveDialog({
    defaultUri: doc.isUntitled
      ? undefined
      : doc.uri.with({ path: doc.uri.path.replace(/\.[^/.]+$/, '') + '.' + ext }),
    filters: { [ext.toUpperCase()]: [ext] },
  });
  if (!target || target.toString() === doc.uri.toString()) return;
  // A static export only needs embedded images and CSS. Disable scripts and network requests.
  const html =
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">' +
    snapshot;
  await vscode.workspace.fs.writeFile(target, asPdf ? await printPdf(html) : Buffer.from(html));
  void vscode.window.showInformationMessage('Saved ' + target.fsPath);
}
