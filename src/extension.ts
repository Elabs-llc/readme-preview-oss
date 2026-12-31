import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { embedImage } from './images';
import { savePreview } from './export';
import { render } from './render';

/** Reuse a document’s preview when the command is invoked from another editor group. */
export function activate(context: vscode.ExtensionContext) {
  const panels = new Map<string, vscode.WebviewPanel>();
  context.subscriptions.push(
    vscode.commands.registerCommand('readmePreview.open', () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document.languageId !== 'markdown')
        return vscode.window.showInformationMessage('Open a Markdown file first.');
      const doc = editor.document,
        key = doc.uri.toString();
      const existing = panels.get(key);
      if (existing) return existing.reveal(vscode.ViewColumn.Beside, true);
      createPreview(context, doc, panels);
    }),
  );
}

/** The panel owns all document listeners and releases them when it closes. */
function createPreview(
  context: vscode.ExtensionContext,
  doc: vscode.TextDocument,
  panels: Map<string, vscode.WebviewPanel>,
) {
  const key = doc.uri.toString();
  const title = vscode.workspace.asRelativePath(doc.uri).split(/[\\/]/).pop() || 'Markdown';
  const root = vscode.workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath || dirname(doc.fileName);
  const panel = vscode.window.createWebviewPanel(
    'readmePreview',
    'Preview · ' + title,
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: ['media', 'dist'].map((p) =>
        vscode.Uri.joinPath(context.extensionUri, p),
      ),
    },
  );
  panels.set(key, panel);
  const view = panel.webview;
  const asset = (p: string) =>
    view.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, p)).toString();
  const contents = (p: string) => readFileSync(context.asAbsolutePath(p), 'utf8');
  const nonce = randomBytes(18).toString('hex');
  // Load static styles once per panel instead of reading three files on every edit.
  const styles = {
    dark: contents('dist/dark.css'),
    light: contents('dist/light.css'),
    base: contents('media/style.css'),
  };
  let timer: NodeJS.Timeout | undefined,
    revision = 0;
  const renderPreview = async () => {
    const current = ++revision;
    const html = await render(
      doc.getText(),
      (source) =>
        doc.uri.scheme === 'file'
          ? embedImage(source, dirname(doc.fileName), root)
          : Promise.resolve(''),
      () => current !== revision,
    );
    if (current !== revision) return;
    const config = vscode.workspace.getConfiguration('readmePreview', doc.uri);
    const css = vscode.workspace.isTrusted ? config.get<string>('customCSS', '') : '';
    await view.postMessage({
      type: 'render',
      html,
      css,
      title,
      ...styles,
      sync: config.get('syncScroll', true),
    });
  };
  // Cancel stale image reads immediately, then batch consecutive keystrokes.
  const refresh = () => {
    revision++;
    clearTimeout(timer);
    timer = setTimeout(() => renderPreview().catch(reportError), 140);
  };
  function reportError(error: unknown) {
    void vscode.window.showErrorMessage('ReadMe Preview · ' + String(error));
  }
  const disposables = [
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document === doc) refresh();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('readmePreview')) refresh();
    }),
    vscode.window.onDidChangeActiveColorTheme(refresh),
    vscode.window.onDidChangeTextEditorVisibleRanges((e) => {
      if (
        e.textEditor.document === doc &&
        e.visibleRanges.length &&
        vscode.workspace.getConfiguration('readmePreview', doc.uri).get('syncScroll', true)
      )
        void view.postMessage({ type: 'scroll', line: e.visibleRanges[0].start.line });
    }),
    view.onDidReceiveMessage(async (msg) => {
      try {
        if (msg.type === 'ready') await renderPreview();
        if (msg.type === 'copy' && typeof msg.text === 'string')
          await vscode.env.clipboard.writeText(msg.text);
        if (
          msg.type === 'line' &&
          Number.isInteger(msg.line) &&
          msg.line >= 0 &&
          msg.line < doc.lineCount
        ) {
          vscode.window.visibleTextEditors
            .find((e) => e.document === doc)
            ?.revealRange(doc.lineAt(msg.line).range, vscode.TextEditorRevealType.AtTop);
        }
        if (msg.type === 'export' && typeof msg.html === 'string') {
          await savePreview(doc, msg.html, msg.pdf === true);
        }
      } catch (error) {
        reportError(error);
      }
    }),
  ];
  panel.onDidDispose(() => {
    revision++;
    clearTimeout(timer);
    panels.delete(key);
    disposables.forEach((d) => d.dispose());
  });
  context.subscriptions.push(panel);
  view.html = contents('media/index.html')
    .replaceAll('%NONCE%', nonce)
    .replaceAll('%SOURCE%', view.cspSource)
    .replace(/%FILE\((.*?)\)%/g, (_, p) => asset(p));
}
