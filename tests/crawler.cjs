// Validate generated crawler-visible HTML on every route, including noindex items.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2] || 'build');
const pages = ['index.html', 'en/index.html'];
for (const dir of ['items', 'en/items']) {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (entry.isDirectory()) pages.push(`${dir}/${entry.name}/index.html`);
    }
}
let checked = 0;
for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const runtime = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)].map(match => match[1]);
    assert.equal(runtime.length, 1, `${page}: one external runtime script`);
    assert.match(runtime[0], /^\/site-runtime\.js\?v=[^"]+$/, `${page}: versioned runtime`);
    // Only <base> is allowed to be a relative URL; ignore JSON-LD and HTML text.
    for (const tag of html.matchAll(/<[a-z][^>]*>/gi)) {
        if (/^<base\b/i.test(tag[0])) continue;
        for (const match of tag[0].matchAll(/\s(?:href|src|data-src)="([^"]+)"/gi)) {
            const link = match[1];
            if (/^(?:https?:\/\/|mailto:|tel:|data:|#)/i.test(link)) continue;
            assert.ok(link.startsWith('/') && !link.startsWith('//'), `${page}: non-root local URL ${link}`);
            const url = new URL(link, 'https://example.invalid');
            const pathname = decodeURIComponent(url.pathname);
            const file = path.join(root, pathname.slice(1), pathname.endsWith('/') ? 'index.html' : '');
            assert.ok(fs.existsSync(file) && fs.statSync(file).isFile(), `${page}: missing ${link}`);
            checked++;
        }
    }
}
console.log(`PASS ${pages.length} crawler-facing pages, ${checked} root-relative references, one versioned runtime per page`);
