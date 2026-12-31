# ReadMe Preview

[![Extension CI](https://github.com/Elabs-llc/readme-preview-oss/actions/workflows/ci.yml/badge.svg)](https://github.com/Elabs-llc/readme-preview-oss/actions/workflows/ci.yml) [![MIT licence](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Live Markdown preview for Visual Studio Code — by Elabs LLC.**

Write documentation, inspect diagrams and export polished documents without leaving your editor. ReadMe Preview is a desktop VS Code extension designed for developers, students and open-source maintainers.

## Features

- Live side-by-side Markdown rendering with syntax highlighting, tables and task lists.
- Mermaid diagrams and a navigable heading outline.
- Bidirectional editor and preview scrolling.
- Auto, light and dark themes, plus code-block copying.
- Offline HTML export and PDF export using a locally installed browser.
- Local image embedding and custom CSS in trusted workspaces.

## Installation

Requires desktop VS Code 1.100 or later. To install from source, use Node.js 22 and run:

```bash
npm ci
npm run package
```

In VS Code, run **Extensions: Install from VSIX** and select the generated package.

## Quick start

Open a Markdown file and click the **M↓** editor toolbar button or run **ReadMe Preview: Open to the Side** from the Command Palette. The keyboard shortcut is Ctrl+K, Ctrl+M on Windows/Linux and Cmd+K, Cmd+M on macOS.

Try editing this example:

~~~mermaid
graph LR
  A[Markdown] --> B[Preview]
  B --> C[HTML]
  B --> D[PDF]
~~~

## Settings

| Setting | Purpose |
| --- | --- |
| readmePreview.syncScroll | Synchronize scrolling between editor and preview (enabled by default). |
| readmePreview.customCSS | Add custom preview CSS in trusted workspaces. |

## Privacy and limitations

Raw HTML is rendered as text. Remote images are blocked; use relative local image paths within the workspace or standalone document folder (up to 12 MiB per image). HTML export embeds local images and styles. PDF export uses a light page and requires a supported local browser installation. The browser smoke test requires Chrome; platform compatibility has not been independently verified.

## Development

```bash
npm ci
npm run build
npm run format:check
npm test
```

Press F5 in VS Code to launch the Extension Development Host. Edit source files in `src/` and `media/`; the build regenerates `dist/`.

| Path | Responsibility |
| --- | --- |
| src/extension.ts | Commands, preview panels and update coordination |
| src/render.ts | Markdown rendering and source-line mapping |
| src/images.ts | Local image resolution and workspace boundaries |
| src/export.ts | HTML and PDF export |
| media/view.js | Webview navigation, diagrams, themes and scroll synchronization |

## Contributing

Bug reports, documentation improvements and focused pull requests are welcome. This repository is the community source repository for ReadMe Preview. Please use [GitHub Issues](https://github.com/Elabs-llc/readme-preview-oss/issues) for non-security reports. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). For vulnerabilities, follow the [security policy](SECURITY.md).

## Licence

ReadMe Preview is licensed under the [MIT License](LICENSE). Copyright © 2026 Elabs LLC. Third-party components retain their respective licences.

Developed by **Elabs LLC**, Ghana.
