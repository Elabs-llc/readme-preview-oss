import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
/** Return a portable data URL or leave the alt text visible if an image is unavailable. */
export async function embedImage(source: string, directory: string, root: string): Promise<string> {
  if (!source || /^[a-z]+:|^[\\/]/i.test(source)) return '';
  try {
    const file = resolve(directory, decodeURIComponent(source.split(/[?#]/)[0]));
    const rel = relative(root, file);
    const ext = file.match(/\.(png|gif|jpe?g|webp|svg)$/i)?.[1].toLowerCase();
    if (!ext || rel.startsWith('..') || isAbsolute(rel)) return '';
    // Check the resolved path too. A symlink can point outside the workspace.
    const actual = await realpath(file);
    const inside = relative(await realpath(root), actual);
    if (
      inside.startsWith('..') ||
      isAbsolute(inside) ||
      (await stat(actual)).size > MAX_IMAGE_BYTES
    )
      return '';
    const data = await readFile(actual);
    return (
      'data:image/' +
      (ext === 'svg' ? 'svg+xml' : ext === 'jpg' ? 'jpeg' : ext) +
      ';base64,' +
      data.toString('base64')
    );
  } catch {
    // Broken URLs and deleted files should not stop the preview.
    return '';
  }
}
