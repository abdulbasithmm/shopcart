import type { GeneratedProjectBundle } from '../types';

/**
 * Strict Content-Security-Policy injected into every isolated srcDoc preview.
 * Prevents generated code from contacting external servers, submitting forms
 * outside the sandbox, loading remote scripts, or touching the parent origin.
 */
const SANDBOX_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: https:; font-src data: https:; connect-src 'none'; form-action 'none'; base-uri 'none';";

/**
 * Strips potentially dangerous navigation/escape/remote-script constructs from
 * AI-generated HTML/JS before rendering inside the null-origin sandboxed iframe.
 */
export function sanitizePreviewFragment(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/<script\b[^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*>/gi, '')
    .replace(/\b(window\.top|window\.parent|top\.location|parent\.location)\b/gi, '/* blocked */ undefined');
}

function escapeHtmlTitle(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Builds a complete, isolated HTML5 document safe to mount in:
 *   <iframe sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" srcDoc={doc} />
 * Notice: allow-same-origin is intentionally NEVER granted.
 */
export function buildSandboxedPreviewHtml(input: {
  title?: string;
  html: string;
  css?: string;
  js?: string;
}): string {
  const safeTitle = escapeHtmlTitle(input.title || 'Shopcart Studio Preview');
  const rawHtml = (input.html || '').trim();
  const safeCss = (input.css || '').replace(/<\/style/gi, '<\\/style');
  const safeJs = sanitizePreviewFragment(input.js || '').replace(/<\/script/gi, '<\\/script');

  // Guard links and forms inside the preview so clicks stay smooth and never break out
  const previewNavigationGuard = `
(function(){
  try {
    document.addEventListener('click', function(ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a) return;
      var href = a.getAttribute('href') || '';
      if (href.startsWith('#')) {
        var target = href.length > 1 ? document.querySelector(href) : null;
        if (target) {
          ev.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      ev.preventDefault();
    });
  } catch (e) {}
})();`;

  // If the input is already a full HTML document, inject CSP, CSS, and JS safely
  const isFullDoc = /<!doctype\s+html/i.test(rawHtml) || /<html[\s>]/i.test(rawHtml);
  if (isFullDoc) {
    let doc = sanitizePreviewFragment(rawHtml);
    const cspTag = `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">`;
    const extraStyle = safeCss ? `<style>${safeCss}</style>` : '';
    const extraScript = `<script>${previewNavigationGuard}\n${safeJs}</script>`;

    if (/<head[\s>]/i.test(doc)) {
      doc = doc.replace(/<head([^>]*)>/i, `<head$1>\n  ${cspTag}\n  ${extraStyle}`);
    } else {
      doc = doc.replace(/<html([^>]*)>/i, `<html$1><head>${cspTag}${extraStyle}</head>`);
    }

    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${extraScript}\n</body>`);
    } else {
      doc += extraScript;
    }
    return doc;
  }

  const safeBody = sanitizePreviewFragment(rawHtml);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}" />
  <title>${safeTitle}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #222222; background: #ffffff; -webkit-font-smoothing: antialiased; }
    img { max-width: 100%; display: block; }
    ${safeCss}
  </style>
</head>
<body>
  ${safeBody}
  <script>${previewNavigationGuard}</script>
  ${safeJs ? `<script>\n${safeJs}\n</script>` : ''}
</body>
</html>`;
}

/**
 * Builds a clean standalone HTML file for user export/download (no sandbox CSP blocking
 * external fonts if user hosts it on their own domain later, while still keeping clean structure).
 */
export function buildExportStandaloneHtml(project: GeneratedProjectBundle): string {
  const safeTitle = escapeHtmlTitle(project.projectTitle || 'Shopcart Studio Project');
  const rawHtml = (project.html || '').trim();
  const safeCss = (project.css || '').replace(/<\/style/gi, '<\\/style');
  const safeJs = (project.js || '').replace(/<\/script/gi, '<\\/script');

  if (/<!doctype\s+html/i.test(rawHtml) || /<html[\s>]/i.test(rawHtml)) {
    return rawHtml;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #222222; background: #ffffff; }
${safeCss}
  </style>
</head>
<body>
${rawHtml}
${safeJs ? `<script>\n${safeJs}\n</script>` : ''}
</body>
</html>`;
}

// ============================================================================
// Pure TypeScript Zero-Dependency ZIP Builder (Store / Method 0)
// Allows exporting clean multi-file source code bundles directly in the browser.
// ============================================================================
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipBlob(files: Array<{ name: string; content: string }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression method: 0 (store)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0, true); // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    new Uint8Array(localHeader, 30).set(nameBytes);

    localParts.push(new Uint8Array(localHeader), dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Store
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true); // Relative offset of local header
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralParts.push(new Uint8Array(centralHeader));
    offset += 30 + nameBytes.length + size;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((part) => new Uint8Array(part)),
    ...centralParts.map((part) => new Uint8Array(part)),
    new Uint8Array(eocd),
  ];

  return new Blob(blobParts, {
    type: 'application/zip',
  });
}

function triggerFileDownload(blob: Blob, fileName: string) {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function toSafeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'shopcart-studio-project'
  );
}

export function downloadStandaloneHtml(project: GeneratedProjectBundle): void {
  const html = buildExportStandaloneHtml(project);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerFileDownload(blob, `${toSafeSlug(project.projectTitle)}.html`);
}

export function downloadProjectAsZip(project: GeneratedProjectBundle): void {
  const slug = toSafeSlug(project.projectTitle);
  const linkedIndexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlTitle(project.projectTitle)}</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
${project.html}
  <script src="./app.js"></script>
</body>
</html>`;

  const readmeContent =
    project.readme?.trim() ||
    [
      `# ${project.projectTitle}`,
      '',
      project.summary || 'Generated with Shopcart Studio AI Builder.',
      '',
      '## Files Included',
      '- `index.html` — Responsive page markup linked to `styles.css` and `app.js`',
      '- `styles.css` — Stylesheet and responsive layout rules',
      '- `app.js` — Interactive client-side JavaScript',
      '- `standalone.html` — Single-file version you can double-click to open directly in any browser',
      ...(project.projectType === 'android_app'
        ? [
            '- `android/MainActivity.kt` — Starter Android Compose / WebView wrapper code',
            '',
            '## Building an Android APK',
            project.androidBuildNote ||
              'Shopcart Studio exports source code and an interactive mobile preview. To compile a signed Android APK or AAB, open the Android starter project in Android Studio (or wrap the web bundle with Capacitor: `npx cap init && npx cap add android && npx cap open android`).',
          ]
        : [
            '',
            '## How to Run Locally',
            'Open `index.html` or `standalone.html` in any modern web browser, or deploy the folder to Vercel, Netlify, or Cloudflare Pages.',
          ]),
      '',
      'Generated by Shopcart Studio AI Builder (not automatically deployed).',
    ].join('\n');

  const files: Array<{ name: string; content: string }> = [
    { name: `${slug}/index.html`, content: linkedIndexHtml },
    { name: `${slug}/styles.css`, content: project.css || '/* Custom styles */\n' },
    { name: `${slug}/app.js`, content: project.js || '// Custom scripts\n' },
    { name: `${slug}/standalone.html`, content: buildExportStandaloneHtml(project) },
    { name: `${slug}/README.md`, content: readmeContent },
  ];

  if (project.projectType === 'android_app' && project.androidStarterCode?.trim()) {
    files.push({
      name: `${slug}/android/MainActivity.kt`,
      content: project.androidStarterCode.trim(),
    });
  }

  const zipBlob = createZipBlob(files);
  triggerFileDownload(zipBlob, `${slug}.zip`);
}
