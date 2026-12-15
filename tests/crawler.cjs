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
let checked = 0, embedded = 0;
const checkedPngs = new Map();
for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const runtime = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)].map(match => match[1]);
    const tiles = [...html.matchAll(/<a class="tile[^"]*" href="([^"]+)" data-key="([^"]+)"/g)];
    assert.ok(tiles.length > 0, `${page}: real tile anchors`);
    const language = page.startsWith('en/') ? '/en' : '';
    for (const [, href, key] of tiles) {
        assert.equal(href, `${language}/items/${key.toLowerCase().replace(/_/g, '-')}/`, `${page}: tile language/target`);
    }
    assert.equal(runtime.length, 1, `${page}: one external runtime script`);
    assert.match(runtime[0], /^\/site-runtime\.js\?v=[^"]+$/, `${page}: versioned runtime`);
    // Only <base> is allowed to be a relative URL; ignore JSON-LD and HTML text.
    for (const tag of html.matchAll(/<[a-z][^>]*>/gi)) {
        if (/^<base\b/i.test(tag[0])) continue;
        // An inline sprite must decode to exactly the same optimized PNG bytes as its
        // original published URL. Check unique files once, then reuse the bytes.
        const inline = tag[0].match(/\ssrc="data:image\/png;base64,([A-Za-z0-9+/=]+)"\sdata-image-path="([^"]+)"/i);
        if (inline) {
            const [, data, source] = inline;
            assert.match(source, /^\/resources\/gfx\/items\/(collectibles|trinkets|pockets)\/[^/\\]+\.png$/i, `${page}: inline mod sprite source`);
            if (!checkedPngs.has(source)) checkedPngs.set(source, fs.readFileSync(path.join(root, source.slice(1))).toString('base64'));
            assert.equal(data, checkedPngs.get(source), `${page}: inline sprite differs from source ${source}`);
            embedded++;
        }
        for (const match of tag[0].matchAll(/\s(?:href|src|data-src|data-image-path)="([^"]+)"/gi)) {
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
assert.ok(embedded > 0, 'optimized mod sprites must be embedded in the generated pages');
console.log(`PASS ${pages.length} crawler-facing pages, ${checked} root-relative references, ${embedded} inline sprite references (${checkedPngs.size} original PNGs), one versioned runtime per page`);
