// Conch's Blessing item codex.
// Wide screens: hovering an icon previews it in the side panel and clicking pins it.
// Narrow screens: tapping an icon opens the detail sheet. #ITEM_KEY links open an item.
(() => {
    'use strict';
    const SUPPORTED_LANGUAGES = ['kr', 'en'];
    const LANGUAGE_STORAGE_KEY = 'conch_blessing_language';
    const LANGUAGE_HINT_STORAGE_KEY = 'conch_blessing_language_hint';
    const LANGUAGE_NAMES = { kr: '한국어', en: 'English' };
    const WIDE = window.matchMedia('(min-width: 900px)');
    const HOVER = window.matchMedia('(hover: hover)');
    const FLAGS = ['positive', 'neutral', 'negative'];
    const FLAG_COLORS = { positive: 'var(--pos)', neutral: 'var(--neu)', negative: 'var(--neg)' };

    const POOL_NAMES = {
        ROOM_DEFAULT: ['기본방', 'Default'], ROOM_SHOP: ['상점', 'Shop'], ROOM_ERROR: ['에러방', 'Error Room'],
        ROOM_TREASURE: ['보물방', 'Treasure Room'], ROOM_BOSS: ['보스방', 'Boss Room'], ROOM_MINIBOSS: ['미니보스방', 'Mini-Boss Room'],
        ROOM_SECRET: ['비밀방', 'Secret Room'], ROOM_SUPERSECRET: ['1급 비밀방', 'Super Secret Room'], ROOM_ARCADE: ['아케이드', 'Arcade'],
        ROOM_CURSE: ['저주방', 'Curse Room'], ROOM_CHALLENGE: ['도전방', 'Challenge Room'], ROOM_LIBRARY: ['책방', 'Library'],
        ROOM_SACRIFICE: ['희생방', 'Sacrifice Room'], ROOM_DEVIL: ['악마방', 'Devil Room'], ROOM_ANGEL: ['천사방', 'Angel Room'],
        ROOM_DUNGEON: ['사다리방', 'Crawl Space'], ROOM_BOSSRUSH: ['보스 러시', 'Boss Rush'], ROOM_ISAACS: ['침대방', 'Bedroom'],
        ROOM_BARREN: ['낡은 침대방', 'Barren Bedroom'], ROOM_CHEST: ['금고', 'Vault'], ROOM_DICE: ['주사위방', 'Dice Room'],
        ROOM_BLACK_MARKET: ['블랙 마켓', 'Black Market'], ROOM_GREED_EXIT: ['그리드 탈출방', 'Greed Exit'], ROOM_PLANETARIUM: ['천체관', 'Planetarium'],
        ROOM_TELEPORTER: ['텔레포터방', 'Teleporter Room'], ROOM_TELEPORTER_EXIT: ['텔레포터 출구', 'Teleporter Exit'],
        ROOM_SECRET_EXIT: ['비밀 출구', 'Secret Exit'], ROOM_BLUE: ['블루 키방', 'Blue Room'], ROOM_ULTRASECRET: ['레드 비밀방', 'Ultra Secret Room']
    };

    // ---------- data ----------
    // Prerender supplies the optimized mod sprites. On a built page, reuse the same
    // data URLs already in the static grid instead of duplicating them in the runtime.
    const INLINE_SPRITES = window.CB_INLINE_SPRITES || Object.fromEntries(
        [...document.querySelectorAll('#groups img[data-image-path]')]
            .map(img => [img.getAttribute('data-image-path'), img.getAttribute('src')])
            .filter(([, src]) => src && src.startsWith('data:image/png;base64,'))
    );
    const RAW = (typeof items !== 'undefined' && items) || {};
    const ITEMS = Object.entries(RAW).map(([key, data]) => ({ key, ...data }));
    const BY_KEY = Object.fromEntries(ITEMS.map(item => [item.key, item]));
    const BY_ENGLISH_NAME = {};
    for (const item of ITEMS) {
        if (item.names && item.names.en) BY_ENGLISH_NAME[item.names.en.toLowerCase()] = item.key;
    }
    const isWip = item => item.workingnowflag === true;
    const FX_VIEW = 'fx';
    // Item details show the upgrade presentation in a small embedded player that
    // plays when pressed. Each detail view (desktop panel, mobile sheet) keeps one
    // player for good and only tells it which item to show, so moving between
    // items never reloads the 14 MB page or adds history entries.
    const FX_EMBED = (() => {
        const src = document.getElementById('fxFrame').dataset.src;
        return src + (src.includes('?') ? '&' : '?') + 'embed=1';
    })();
    // Cards and runes are additions to the game, not Magic Conch results.
    const isPocket = item => item.pocket === true;
    // Console-only items (the registry's console = true): hidden, in no pool and no
    // Magic Conch result, so a run never offers them. They get their own group.
    const isConsole = item => item.console === true;
    const GROUPS = [
        { id: 'collectibles', text: 'groupCollectibles', test: item => !isWip(item) && !isPocket(item) && !isConsole(item) && item.type !== 'familiar' && item.type !== 'trinket' },
        { id: 'familiars', text: 'groupFamiliars', test: item => !isWip(item) && !isConsole(item) && item.type === 'familiar' },
        { id: 'trinkets', text: 'groupTrinkets', test: item => !isWip(item) && !isConsole(item) && item.type === 'trinket' },
        { id: 'pockets', text: 'groupPockets', test: item => !isWip(item) && isPocket(item) },
        { id: 'console', text: 'groupConsole', test: item => !isWip(item) && isConsole(item) },
        { id: 'wip', text: 'groupWip', test: isWip }
    ];

    function buildLookup(pool) {
        const map = Object.create(null);
        if (Array.isArray(pool)) {
            for (const entry of pool) {
                if (Array.isArray(entry) && entry.length >= 2) map[String(entry[1])] = Number(entry[0]);
            }
            return map;
        }
        return pool || map;
    }
    const ID_LOOKUP = {
        C: buildLookup(window.COLLECTIBLE_ID_POOL),
        T: buildLookup(window.TRINKET_ID_POOL),
        K: buildLookup(window.CARD_ID_POOL),
        P: buildLookup(window.PILL_ID_POOL)
    };
    const VANILLA = window.VANILLA_ITEMS || {};
    const VANILLA_BY_ENUM = Object.fromEntries(Object.entries(VANILLA).map(([key, item]) =>
        [`${key.split(':')[0]}:${item.enum}`, item]));
    const normalizeSearch = value => String(value || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

    // ---------- state ----------
    // Every page's language is fixed by its address: the home page / and items/<slug>/
    // are Korean, en/ and en/items/<slug>/ English. prerender.cjs writes the language
    // (and an item page's item) on <html>, so search engines, which read pages with an
    // English browser, index each address in its own language. state.language is the
    // reader's saved choice ('auto' when there is none); a choice that differs from the
    // page's language moves to that language's address, never the browser's language.
    const PAGE = document.documentElement.dataset || {};
    const PAGE_LANG = SUPPORTED_LANGUAGES.includes(PAGE.pageLang) ? PAGE.pageLang
        : (String(document.documentElement.lang || '').startsWith('en') ? 'en' : 'kr');
    const state = { language: 'auto', display: PAGE_LANG, query: '', flag: 'all', filters: {}, pinned: null, preview: null, sheetKey: null };
    const FX_MARK = '<!--fx-->';

    const lang = () => state.display;
    const t = (key, vars) => getText(key, lang(), vars);
    // Every item also has its own page (items/<slug>/, English under en/), written by
    // prerender.cjs so search engines can read it without running this script.
    const itemSlug = key => String(key).toLowerCase().replace(/_/g, '-');
    const itemHref = (key, language = lang()) => `/${language === 'en' ? 'en/' : ''}items/${itemSlug(key)}/`;
    // Root-relative links work even when a crawler ignores <base> on a nested page.
    const homeHref = (language = lang()) => (language === 'en' ? '/en/' : '/');
    // This page in another language, keeping an open item's #KEY.
    const languageUrl = language => new URL(`${PAGE.pageItem ? itemHref(PAGE.pageItem, language) : homeHref(language)}${location.hash}`, document.baseURI).href;
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const localized = (item, field) => (item[field] && (item[field][lang()] ?? item[field].en)) || '';
    const itemName = item => localized(item, 'names') || item.key;
    // "티르핑 (Tyrfing)": the other language's name helps searches.
    const itemLabel = item => {
        const name = itemName(item);
        const other = item.names && item.names[lang() === 'kr' ? 'en' : 'kr'];
        return `${name}${other && other !== name ? ` (${other})` : ''}`;
    };
    // "티르핑 (Tyrfing) | 소라고둥의 축복 도감". A bar, not a dash, ends the item part,
    // since names such as "B -" end in a dash.
    const itemTitle = item => `${itemLabel(item)} | ${t('pageTitle')}`;
    const effects = item => {
        const lines = item.eids && (item.eids[lang()] || item.eids.en);
        return Array.isArray(lines) ? lines : [];
    };
    const titleCase = raw => String(raw).toLowerCase().split(/[_\s]+/).filter(Boolean)
        .map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
    const flagColor = flag => FLAG_COLORS[flag] || 'transparent';
    const poolsOf = item => (item.pools || []).map(pool => (typeof pool === 'string' ? pool : Object.keys(pool).find(k => k.startsWith('ROOM_')))).filter(Boolean);
    const poolName = pool => (POOL_NAMES[pool] || [])[lang() === 'kr' ? 0 : 1] || titleCase(pool.replace(/^ROOM_/, ''));
    // Stacking counts more copies only. A golden copy or Mom's Box is a separate
    // fact for trinkets: a trinket may stack and ignore them, or the reverse.
    const stackingOf = item => (item.stackable === true ? 'stacks' : item.stackable === false ? 'noStack' : null);
    const goldenOf = item => (item.type !== 'trinket' ? null : Object.keys(item.golden || {}).length ? 'goldenYes' : 'goldenNo');
    // In game an item plays its own presentation if it has one, else its flag's
    // default animation; only its own presentation counts for the filter.
    const hasOwnFx = item => item.fx === 'applied';
    // Missing WIP art is known during generation: render the same fallback without an HTTP 404.
    const sprite = (item, size, alt = '') => {
        const initial = escapeHtml(Array.from(itemName(item))[0] || '?');
        if (isWip(item) && !item.gfx) {
            return `<span class="sprite-fallback" aria-hidden="true" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.5)}px">${initial}</span>`;
        }
        // Sprite paths from either registry are local to the site, not the current page.
        const gfx = item.gfx || `resources/gfx/items/collectibles/${item.key.toLowerCase()}.png`;
        const rootPath = '/' + gfx.replace(/^\/+/, '');
        const src = INLINE_SPRITES[rootPath] || rootPath;
        return `<img class="sprite${item.spriteFrame ? ' sprite-strip' : ''}" src="${escapeHtml(src)}" data-image-path="${escapeHtml(rootPath)}" alt="${escapeHtml(alt)}" width="${size}" height="${size}" loading="lazy" decoding="async" data-initial="${initial}">`;
    };
    document.addEventListener('error', event => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement) || !img.classList.contains('sprite')) return;
        const fallback = document.createElement('span');
        fallback.className = 'sprite-fallback';
        fallback.setAttribute('aria-hidden', 'true');
        fallback.textContent = img.dataset.initial || '?';
        const size = img.getBoundingClientRect().width || Number(img.getAttribute('width')) || 32;
        fallback.style.width = fallback.style.height = `${size}px`;
        fallback.style.fontSize = `${Math.round(size * 0.5)}px`;
        img.replaceWith(fallback);
    }, true);

    // A reference such as "C:DEAD_EYE" (origin) or a synergy key: this mod's item, or a vanilla one.
    function resolveReference(prefix, raw) {
        const ownKey = BY_KEY[raw] ? raw : BY_ENGLISH_NAME[String(raw).toLowerCase()];
        if (ownKey) return { own: BY_KEY[ownKey] };
        const vanilla = VANILLA_BY_ENUM[`${prefix}:${raw}`];
        const id = vanilla ? vanilla.id : ID_LOOKUP[prefix] && ID_LOOKUP[prefix][raw];
        const metadata = vanilla || VANILLA[`${prefix}:${id}`];
        return { label: metadata ? itemName(metadata) : titleCase(raw), vanilla: metadata,
            id: id !== undefined ? `${prefix === 'T' ? 't' : prefix === 'K' ? 'k' : prefix === 'P' ? 'p' : 'c'}${id}` : '' };
    }
    function originOf(item) {
        if (!item.origin) return null;
        const at = item.origin.indexOf(':');
        const prefix = at > 0 ? item.origin.slice(0, at) : 'C';
        return resolveReference(prefix, at > 0 ? item.origin.slice(at + 1) : item.origin);
    }
    const CHILDREN = {};
    const EVOLUTION_SOURCES = {};
    for (const item of ITEMS) {
        const origin = originOf(item);
        if (origin && origin.own && FLAGS.includes(item.flag)) (CHILDREN[origin.own.key] = CHILDREN[origin.own.key] || []).push(item);
        for (const route of item.evolutions || []) {
            if (BY_KEY[route.target]) (EVOLUTION_SOURCES[route.target] = EVOLUTION_SOURCES[route.target] || [])
                .push({ source: item, conditions: route.conditions });
        }
    }

    function matchesQuery(item) {
        const query = normalizeSearch(state.query.trim());
        if (!query) return true;
        const origin = originOf(item);
        const haystack = [
            item.key, item.names && item.names.en, item.names && item.names.kr, localized(item, 'descriptions'),
            origin && (origin.own ? Object.values(origin.own.names || {}).join(' ') : origin.label),
            origin && origin.vanilla && Object.values(origin.vanilla.names).join(' '), ...effects(item)
        ].join('\n');
        return normalizeSearch(haystack).includes(query);
    }
    const matchesFlag = item => state.flag === 'all' || item.flag === state.flag;

    // The filter button opens extra conditions. Values chosen in one group widen the
    // match (any of them), except groups marked `every`; groups narrow it (all of them).
    const FILTERS = [
        { id: 'kind', text: 'filterKind', values: ['passive', 'active', 'familiar', 'trinket', 'pocket'],
            label: value => t(value === 'pocket' ? 'groupPockets' : value),
            test: (item, value) => (isPocket(item) ? 'pocket' : item.type) === value },
        { id: 'quality', text: 'filterQuality', values: ['0', '1', '2', '3', '4'],
            label: value => `★${value}`, test: (item, value) => typeof item.quality === 'number' && String(item.quality) === value },
        { id: 'pool', text: 'pools', values: Object.keys(POOL_NAMES), label: poolName, test: (item, value) => poolsOf(item).includes(value) },
        { id: 'stacking', text: 'stacking', values: ['stacks', 'noStack'], label: value => t(value),
            test: (item, value) => stackingOf(item) === value },
        { id: 'golden', text: 'goldenBox', values: ['goldenYes', 'goldenNo'], label: value => t(value),
            test: (item, value) => goldenOf(item) === value },
        { id: 'feature', text: 'filterFeature', every: true, values: ['fx', 'synergies', 'evolution'], label: value => t(`feature_${value}`),
            test: (item, value) => (value === 'fx' ? hasOwnFx(item)
                : value === 'synergies' ? Object.keys(item.synergies || {}).length > 0
                    : Boolean((item.evolutions || []).length || EVOLUTION_SOURCES[item.key])) }
    ];
    const chosenFilters = group => state.filters[group.id] || [];
    const activeFilterCount = () => FILTERS.reduce((n, group) => n + chosenFilters(group).length, 0);
    const matchesFilters = item => FILTERS.every(group => {
        const chosen = chosenFilters(group);
        if (!chosen.length) return true;
        return group.every ? chosen.every(value => group.test(item, value)) : chosen.some(value => group.test(item, value));
    });
    const isVisible = item => matchesQuery(item) && matchesFlag(item) && matchesFilters(item);

    // ---------- storage ----------
    function readStoredLanguage() {
        try { return localStorage.getItem(LANGUAGE_STORAGE_KEY); } catch (_) { return null; }
    }
    function storeLanguage(value) {
        try {
            if (value === 'auto') localStorage.removeItem(LANGUAGE_STORAGE_KEY);
            else localStorage.setItem(LANGUAGE_STORAGE_KEY, value);
        } catch (_) { /* private mode */ }
    }
    // A saved explicit choice; 'auto' (also what older visits saved) means none.
    function savedLanguage() {
        const saved = readStoredLanguage();
        return SUPPORTED_LANGUAGES.includes(saved) ? saved : 'auto';
    }
    // An explicit choice that differs from the address moves to this page in that
    // language. Only a choice the reader made does this: never the browser's language,
    // since search engines would follow such a move too.
    function followSavedLanguage() {
        state.language = savedLanguage();
        if (state.language === 'auto' || state.language === PAGE_LANG) return false;
        location.replace(languageUrl(state.language));
        return true;
    }

    // ---------- static texts ----------
    function applyTexts() {
        document.documentElement.lang = lang() === 'kr' ? 'ko' : 'en';
        updateTitle();
        document.querySelectorAll('[data-text]').forEach(el => { el.textContent = t(el.dataset.text); });
        document.querySelectorAll('[data-placeholder]').forEach(el => { el.placeholder = t(el.dataset.placeholder); });
        document.getElementById('searchClear').setAttribute('aria-label', t('clearSearch'));
        document.getElementById('dialogClose').setAttribute('aria-label', t('close'));
        // The auto option names the page's language, which it follows.
        document.getElementById('autoOption').textContent = t('autoDetect', { lang: LANGUAGE_NAMES[lang()] || lang() });
        const frame = document.getElementById('fxFrame');
        frame.title = t(frame.dataset.title);
        document.getElementById('languageSelect').value = state.language;
    }

    // A reader whose browser prefers the other language, and who has not chosen one,
    // gets a small link to this page in that language. It floats over the page
    // (position: fixed), so it never moves the layout, and closing it is remembered.
    // It never moves the reader by itself: search engines read with an English browser.
    function languageHintDismissed() {
        try { return localStorage.getItem(LANGUAGE_HINT_STORAGE_KEY) === 'closed'; } catch (_) { return false; }
    }
    function updateLanguageHint() {
        const other = detectAndSetLanguage();
        const show = state.language === 'auto' && other !== lang() && SUPPORTED_LANGUAGES.includes(other) && !languageHintDismissed();
        let hint = document.getElementById('languageHint');
        if (!show) {
            if (hint) hint.hidden = true;
            return;
        }
        if (!hint) {
            hint = document.createElement('aside');
            hint.id = 'languageHint';
            hint.className = 'language-hint';
            hint.innerHTML = '<a class="language-hint-link"></a><button type="button" class="language-hint-close">&times;</button>';
            // The address is worked out on the click, so an item opened since (#KEY) goes along.
            hint.querySelector('a').addEventListener('click', event => { event.currentTarget.href = languageUrl(event.currentTarget.lang === 'ko' ? 'kr' : 'en'); });
            hint.querySelector('button').addEventListener('click', () => {
                try { localStorage.setItem(LANGUAGE_HINT_STORAGE_KEY, 'closed'); } catch (_) { /* private mode */ }
                hint.hidden = true;
            });
            document.body.appendChild(hint);
        }
        // Written in the language it offers, for the reader who prefers that language.
        const link = hint.querySelector('a');
        link.lang = other === 'kr' ? 'ko' : 'en';
        link.hreflang = link.lang;
        link.href = languageUrl(other);
        link.textContent = getText('languageHint', other);
        hint.querySelector('button').setAttribute('aria-label', getText('close', other));
        hint.setAttribute('aria-label', LANGUAGE_NAMES[other]);
        hint.hidden = false;
    }

    // ---------- grid ----------
    // The static pages carry these chips too, so the row never appears late and
    // pushes the grid down (PageSpeed counted that as a layout shift).
    function flagsHtml() {
        return ['all', ...FLAGS].map(flag =>
            `<button type="button" class="chip" data-flag="${flag}" style="--flag:${flagColor(flag)}" aria-pressed="${state.flag === flag}">${escapeHtml(t(flag === 'all' ? 'allFlags' : flag))}</button>`
        ).join('');
    }

    function renderFlags() {
        document.getElementById('flagChips').innerHTML = flagsHtml();
    }

    // Each option shows how many items it covers on its own; options no item has are left out.
    function renderFilterPanel() {
        const counted = ITEMS.filter(item => !isWip(item));
        document.getElementById('filterPanel').innerHTML = FILTERS.map(group => {
            const chips = group.values.map(value => ({ value, count: counted.filter(item => group.test(item, value)).length }))
                .filter(option => option.count > 0)
                .map(({ value, count }) => `<button type="button" class="chip" data-filter="${group.id}" data-value="${escapeHtml(value)}" aria-pressed="${chosenFilters(group).includes(value)}">${escapeHtml(group.label(value))}<span class="chip-count">${count}</span></button>`)
                .join('');
            if (!chips) return '';
            return `<fieldset class="filter-group"><legend>${escapeHtml(t(group.text))}${group.every ? ` <small>${escapeHtml(t('filterEvery'))}</small>` : ''}</legend><div class="filter-chips">${chips}</div></fieldset>`;
        }).join('') + `<div class="filter-actions"><button type="button" class="filter-reset" data-filter-reset>${escapeHtml(t('filterReset'))}</button></div>`;
        updateFilterToggle();
    }

    function updateFilterToggle() {
        const toggle = document.getElementById('filterToggle');
        const count = activeFilterCount();
        const badge = document.getElementById('filterBadge');
        badge.hidden = count === 0;
        badge.textContent = String(count);
        toggle.classList.toggle('active', count > 0);
        const label = count ? `${t('filters')} (${count})` : t('filters');
        toggle.setAttribute('aria-label', label);
        toggle.title = label;
    }

    function setFilterPanelOpen(open) {
        document.getElementById('filterPanel').hidden = !open;
        document.getElementById('filterToggle').setAttribute('aria-expanded', String(open));
    }

    // Keep real links in both static and rendered HTML so all crawlers can discover
    // the item pages. Plain clicks retain the in-place preview/pin/sheet interaction.
    function groupsHtml() {
        return GROUPS.map(group => {
            const list = ITEMS.filter(group.test);
            if (!list.length) return '';
            const tiles = list.map(item => {
                const label = itemName(item);
                return `<a class="tile${isWip(item) ? ' wip' : ''}${item.flag ? ' has-flag' : ''}" href="${escapeHtml(itemHref(item.key))}" data-key="${escapeHtml(item.key)}" style="--flag:${flagColor(item.flag)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${sprite(item, 64, label)}${isWip(item) ? '<span class="wip-mark">WIP</span>' : ''}</a>`;
            }).join('');
            return `<section class="group" data-group="${group.id}"><h2 class="group-title">${escapeHtml(t(group.text))} <span>${list.length}</span></h2><div class="icons">${tiles}</div></section>`;
        }).join('');
    }

    function renderGroups() {
        document.getElementById('groups').innerHTML = groupsHtml();
        updateFilters();
        markCurrent();
    }

    // Filters dim tiles in place so the codex layout never jumps around.
    function updateFilters() {
        let visible = 0;
        const counted = ITEMS.filter(item => !isWip(item));
        document.querySelectorAll('.tile').forEach(tile => {
            const item = BY_KEY[tile.dataset.key];
            const show = isVisible(item);
            tile.classList.toggle('dim', !show);
            if (show && !isWip(item)) visible += 1;
        });
        const filtering = state.query.trim() || state.flag !== 'all' || activeFilterCount() > 0;
        document.getElementById('resultCount').textContent = filtering
            ? t('matchCount', { n: visible, total: counted.length })
            : t('itemCount', { n: counted.length });
        document.getElementById('emptyState').hidden = !(filtering && visible === 0);
        document.getElementById('searchClear').hidden = !state.query;
    }

    const currentKey = () => (WIDE.matches ? state.pinned : state.sheetKey);
    function markCurrent() {
        const current = currentKey();
        document.querySelectorAll('.tile').forEach(tile => {
            tile.setAttribute('aria-current', tile.dataset.key === current ? 'true' : 'false');
        });
    }

    // The tab names the pinned (or open) item, as its prerendered page does; an item
    // page keeps its own item's name while nothing else is open, and the home page its
    // prerendered title (homeTitle), which search engines read from the running page.
    function updateTitle() {
        const item = BY_KEY[currentKey()] || BY_KEY[PAGE.pageItem];
        document.title = item ? itemTitle(item) : t('homeTitle');
    }

    // ---------- detail ----------
    const stars = quality => (typeof quality === 'number'
        ? `<span class="stars" aria-label="Quality ${quality}">${'★'.repeat(quality)}<i>${'★'.repeat(Math.max(0, 4 - quality))}</i></span>` : '');
    // A real link to the item's page, so a new tab or a crawler can follow it; a plain click selects in place.
    const itemLink = item => `<a class="link" href="${escapeHtml(itemHref(item.key))}" data-goto="${escapeHtml(item.key)}">${sprite(item, 28)}${escapeHtml(itemName(item))}</a>`;
    // "Dead Eye · c373": a vanilla reference's name in the other language and its ID.
    const referenceSecondary = ref => {
        const otherName = ref.vanilla && ref.vanilla.names[lang() === 'kr' ? 'en' : 'kr'];
        return [otherName !== ref.label ? otherName : '', ref.id].filter(Boolean).join(' · ');
    };
    const referenceHtml = ref => {
        if (ref.own) return itemLink(ref.own);
        const secondary = referenceSecondary(ref);
        return `<span class="reference">${ref.vanilla ? sprite(ref.vanilla, 32) : ''}<span class="reference-text"><span class="reference-name">${escapeHtml(ref.label)}</span>
            ${secondary ? `<small>${escapeHtml(secondary)}</small>` : ''}</span></span>`;
    };
    const referenceText = ref => {
        if (ref.own) return itemName(ref.own);
        const secondary = referenceSecondary(ref);
        return secondary ? `${ref.label} (${secondary})` : ref.label;
    };

    const upgradePath = (origin, target) => `<div class="path">${referenceHtml(origin)}<span class="arrow">→</span>
        <span class="badge flag ${escapeHtml(target.flag)}">${escapeHtml(t('answer', { flag: t(target.flag) }))}</span>
        <span class="arrow">→</span>${itemLink(target)}</div><p class="path-note">${escapeHtml(t('flagDesc_' + target.flag))}</p>`;
    const evolutionPath = (source, target, conditions) => `<div class="path">${itemLink(source)}<span class="arrow">→</span>${itemLink(target)}</div>
        <p class="path-note">${escapeHtml(t('evolutionCondition'))}: ${escapeHtml(conditions[lang()] || conditions.en || '')}</p>`;

    const synergyEntries = item => Object.entries(item.synergies || {}).map(([key, textByLang]) => {
        const prefix = (item.synergy_types && item.synergy_types[key]) === 'trinket' ? 'T' : 'C';
        return { key, textByLang, ref: resolveReference(prefix, key), body: textByLang[lang()] || textByLang.en || '' };
    });

    function synergyRows(item) {
        return synergyEntries(item).map(({ key, textByLang, ref, body }) => {
            const names = ref.own ? ref.own.names : ref.vanilla && ref.vanilla.names;
            const search = normalizeSearch([key, ref.id, ...Object.values(names || {}), ...Object.values(textByLang)].join('\n'));
            return `<div class="syn" data-synergy-search="${escapeHtml(search)}"><div class="syn-name">${referenceHtml(ref)}</div><p>${escapeHtml(body)}</p></div>`;
        }).join('');
    }

    // A trinket's golden / Mom's Box states, each with the effect lines it changes.
    // Golden and Mom's Box usually do the same; then they share one state.
    function goldenStates(item) {
        const golden = item.golden && (item.golden[lang()] || item.golden.en);
        if (!golden) return [];
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const states = same(golden.golden, golden.momsBox)
            ? [['either', golden.golden], ['both', golden.both]]
            : [['golden', golden.golden], ['momsBox', golden.momsBox], ['both', golden.both]];
        return states.filter(([, lines]) => lines && lines.length);
    }
    const goldenRows = item => goldenStates(item).map(([state, lines]) => [t('golden_' + state), lines]);

    // The effect list in one golden / Mom's Box state, as EID shows it in game: an
    // effect line that reads the same with its numbers blanked out takes the
    // state's line, with only the numbers that changed in gold; a state's line with
    // no such counterpart (an `append` line) is new and added at the end, all gold.
    const NUMBER = /(?<!\d)(?<!\d\.)\d+(?:\.\d+)?(?!\.?\d)/g;
    const blanked = line => line.replace(NUMBER, '#');
    const gold = text => `<span class="gold">${escapeHtml(text)}</span>`;
    function changedNumbersHtml(line, before) {
        const old = before.match(NUMBER) || [];
        let html = '', last = 0, n = 0;
        for (const match of line.matchAll(NUMBER)) {
            html += escapeHtml(line.slice(last, match.index));
            html += match[0] === old[n++] ? escapeHtml(match[0]) : gold(match[0]);
            last = match.index + match[0].length;
        }
        return html + escapeHtml(line.slice(last));
    }
    function effectItemsHtml(lines, stateLines = []) {
        const html = lines.map(escapeHtml);
        const used = new Set();
        const added = [];
        for (const line of stateLines) {
            const at = lines.findIndex((other, i) => !used.has(i) && blanked(other) === blanked(line));
            if (at < 0) {
                added.push(gold(line));
                continue;
            }
            used.add(at);
            html[at] = changedNumbersHtml(line, lines[at]);
        }
        return html.concat(added).map(text => `<li>${text}</li>`).join('');
    }

    // The details rows: [label, text], or [label, [chips]] for lists.
    function factRows(item) {
        const facts = [];
        const pools = poolsOf(item);
        if (pools.length) facts.push([t('pools'), pools.map(poolName)]);
        if (stackingOf(item)) facts.push([t('stacking'), t(stackingOf(item))]);
        if (goldenOf(item)) facts.push([t('goldenBox'), t(goldenOf(item))]);
        if (item.tags) facts.push([t('tags'), item.tags.split(/\s+/).filter(Boolean)]);
        if (item.shopprice) facts.push([t('shopPrice'), `${item.shopprice}¢`]);
        if (item.devilprice) facts.push([t('devilPrice'), '♥'.repeat(Math.max(1, item.devilprice))]);
        if (item.maxcharges) facts.push([t('charges'), String(item.maxcharges)]);
        return facts;
    }

    // "패시브" etc.; a card type the texts do not name reads as a card.
    const kindText = item => {
        if (isWip(item)) return t('wip');
        const label = t(item.type || 'passive');
        if (label !== item.type) return label;
        return t(isPocket(item) ? 'card' : 'passive');
    };

    // An item page's own item is that page's heading (h1); everywhere else details use h2.
    function detailHtml(item, heading = 'h2') {
        const name = itemName(item);
        const otherName = lang() === 'kr' ? item.names && item.names.en : item.names && item.names.kr;
        const description = localized(item, 'descriptions');
        const head = `
            <header class="d-head">
                <div class="d-icon" style="--flag:${flagColor(item.flag)}">${sprite(item, 64)}</div>
                <div class="d-title">
                    <${heading}>${escapeHtml(name)}</${heading}>
                    ${otherName && otherName !== name ? `<p class="d-sub">${escapeHtml(otherName)}</p>` : ''}
                    <div class="badges">
                        <span class="badge">${escapeHtml(kindText(item))}</span>
                        ${isConsole(item) ? `<span class="badge console" title="${escapeHtml(t('consoleSource'))}">${escapeHtml(t('consoleBadge'))}</span>` : ''}
                        ${item.flag ? `<span class="badge flag ${escapeHtml(item.flag)}" title="${escapeHtml(t('flagDesc_' + item.flag))}">${escapeHtml(t(item.flag))}</span>` : ''}
                        ${!isWip(item) && item.type !== 'trinket' ? stars(item.quality) : ''}
                    </div>
                </div>
            </header>`;
        if (isWip(item)) {
            return `${head}<p class="d-quote">${escapeHtml(t('wipText'))}</p>`;
        }

        // A trinket that golden copies or Mom's Box change switches its effect list
        // between those states in place (the buttons beside the heading).
        const lines = effects(item);
        const states = goldenStates(item);
        const stateTabs = states.length
            ? `<div class="golden-tabs" role="group" aria-label="${escapeHtml(t('goldenEffects'))}">${[['base'], ...states].map(([state], i) =>
                `<button type="button" class="chip" data-golden-state="${state}" aria-pressed="${i === 0}">${escapeHtml(t('goldenTab_' + state))}</button>`).join('')}</div>` : '';
        const effectLists = [`<ul class="d-effects" data-golden-list="base">${effectItemsHtml(lines)}</ul>`]
            .concat(states.map(([state, stateLines]) => `<ul class="d-effects" data-golden-list="${state}" hidden>${effectItemsHtml(lines, stateLines)}</ul>`));
        const effectsHtml = lines.length
            ? `<section class="d-section d-effects-section"><div class="d-section-head"><h3>${escapeHtml(t('effects'))}</h3>${stateTabs}</div>${effectLists.join('')}</section>` : '';
        const obtainText = isPocket(item) ? t('pocketSource_' + item.type) : isConsole(item) ? t('consoleSource') : '';
        const obtainHtml = obtainText
            ? `<section class="d-section d-obtain"><h3>${escapeHtml(t('obtain'))}</h3><p class="path-note">${escapeHtml(obtainText)}</p></section>` : '';

        const origin = originOf(item);
        const children = CHILDREN[item.key] || [];
        let upgradeHtml = '';
        if (origin && FLAGS.includes(item.flag)) {
            upgradeHtml = `<section class="d-section d-upgrade"><h3>${escapeHtml(t('upgrade'))}</h3>${upgradePath(origin, item)}</section>`;
        }
        const childrenHtml = children.length
            ? `<section class="d-section d-upgrade-results"><h3>${escapeHtml(t('upgradeResults'))}</h3>${children.map(child => upgradePath({ own: item }, child)).join('')}</section>` : '';
        const evolutionSources = EVOLUTION_SOURCES[item.key] || [];
        const evolutionTargets = (item.evolutions || []).filter(route => BY_KEY[route.target]);
        const evolutionHtml = (evolutionSources.length
            ? `<section class="d-section d-evolution-from"><h3>${escapeHtml(t('evolvesFrom'))}</h3>${evolutionSources.map(route => evolutionPath(route.source, item, route.conditions)).join('')}</section>` : '')
            + (evolutionTargets.length
                ? `<section class="d-section d-evolution-into"><h3>${escapeHtml(t('evolvesInto'))}</h3>${evolutionTargets.map(route => evolutionPath(item, BY_KEY[route.target], route.conditions)).join('')}</section>` : '');

        const synergies = Object.entries(item.synergies || {});
        let synergyHtml = '';
        if (synergies.length) {
            synergyHtml = `<section class="d-section d-synergies"><h3>${escapeHtml(t('synergies'))} · ${synergies.length}</h3>
                ${synergies.length > 6 ? `<input type="search" class="syn-filter" data-synergy-filter autocomplete="off" spellcheck="false" aria-label="${escapeHtml(t('synergyFilter'))}" placeholder="${escapeHtml(t('synergyFilter'))}">` : ''}
                <div class="syn-list">${synergyRows(item)}<p class="path-note" data-synergy-empty hidden>${escapeHtml(t('noSynergyMatch'))}</p></div></section>`;
        }

        const facts = factRows(item);
        const factValue = value => (Array.isArray(value)
            ? `<div class="mini-chips">${value.map(chip => `<span class="mini-chip">${escapeHtml(chip)}</span>`).join('')}</div>` : escapeHtml(value));
        const factsHtml = facts.length
            ? `<section class="d-section"><h3>${escapeHtml(t('details'))}</h3><dl class="facts">${facts.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${factValue(value)}</dd>`).join('')}</dl></section>` : '';

        return `${head}
            ${description ? `<p class="d-quote">“${escapeHtml(description)}”</p>` : ''}
            ${effectsHtml}${obtainHtml}${upgradeHtml}${FX_MARK}${childrenHtml}${evolutionHtml}${factsHtml}
            <div class="d-actions"><button type="button" class="button ghost" data-copy-link="${escapeHtml(item.key)}">${escapeHtml(t('copyLink'))}</button></div>${synergyHtml}`;
    }

    // ---------- plain text ----------
    // An item's detail as plain text. The home page's text list and prerender.cjs's
    // llms.txt files read it, so tools that read a page as text (AI assistants, text
    // browsers), which skip the icon tiles, still see every item's effects.
    function itemText(item) {
        const name = itemName(item);
        const other = item.names && item.names[lang() === 'kr' ? 'en' : 'kr'];
        const text = {
            key: item.key, href: itemHref(item.key), name, otherName: other && other !== name ? other : '',
            kind: kindText(item), quality: !isWip(item) && item.type !== 'trinket' && typeof item.quality === 'number' ? item.quality : null,
            quote: isWip(item) ? t('wipText') : localized(item, 'descriptions'),
            effects: [], golden: [], obtain: '', upgrade: [], upgradeResults: [], evolvesFrom: [], evolvesInto: [], facts: [], synergies: []
        };
        if (isWip(item)) return text;
        const pathText = (origin, target) => `${referenceText(origin)} → ${t('answer', { flag: t(target.flag) })} → ${itemName(target)}`;
        const evolutionText = (source, target, conditions) =>
            `${itemName(source)} → ${itemName(target)} (${t('evolutionCondition')}: ${conditions[lang()] || conditions.en || ''})`;
        const origin = originOf(item);
        return Object.assign(text, {
            effects: effects(item).filter(line => line.trim()),
            golden: goldenRows(item),
            obtain: isPocket(item) ? t('pocketSource_' + item.type) : isConsole(item) ? t('consoleSource') : '',
            upgrade: origin && FLAGS.includes(item.flag) ? [pathText(origin, item)] : [],
            upgradeResults: (CHILDREN[item.key] || []).map(child => pathText({ own: item }, child)),
            evolvesFrom: (EVOLUTION_SOURCES[item.key] || []).map(route => evolutionText(route.source, item, route.conditions)),
            evolvesInto: (item.evolutions || []).filter(route => BY_KEY[route.target])
                .map(route => evolutionText(item, BY_KEY[route.target], route.conditions)),
            facts: factRows(item).map(([label, value]) => [label, Array.isArray(value) ? value.join(', ') : value]),
            synergies: synergyEntries(item).map(({ ref, body }) => [referenceText(ref), body])
        });
    }

    // Under the tiles on the home page: every released item with its effects and upgrade
    // path, collapsed. Synergies stay on the item pages and in llms-full.txt.
    function catalogHtml(open) {
        const sections = GROUPS.filter(group => group.id !== 'wip').map(group => {
            const list = ITEMS.filter(group.test);
            if (!list.length) return '';
            const rows = list.map(item => {
                const text = itemText(item);
                const meta = [text.kind, text.quality !== null ? `★${text.quality}` : ''].filter(Boolean).join(' · ');
                const lines = [...text.effects, ...text.upgrade.map(path => `${t('upgrade')}: ${path}`)];
                return `<dt><a class="catalog-name" href="${escapeHtml(text.href)}" data-goto="${escapeHtml(item.key)}">${escapeHtml(text.name)}</a>`
                    + `${text.otherName ? ` <span class="catalog-sub">${escapeHtml(text.otherName)}</span>` : ''} <span class="catalog-meta">${escapeHtml(meta)}</span></dt>`
                    + `<dd>${text.quote ? `<p class="catalog-quote">“${escapeHtml(text.quote)}”</p>` : ''}<ul>${lines.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul></dd>`;
            }).join('');
            return `<section class="catalog-group"><h3>${escapeHtml(t(group.text))} <span>${list.length}</span></h3><dl>${rows}</dl></section>`;
        }).join('');
        const fullText = lang() === 'en' ? 'en/llms-full.txt' : 'llms-full.txt';
        return `<details class="catalog"${open ? ' open' : ''}><summary>${escapeHtml(t('catalogTitle'))}</summary>`
            + `<p class="catalog-note">${escapeHtml(t('catalogNote'))} <a href="/${fullText}">${fullText}</a></p>${sections}</details>`;
    }

    // Item pages carry their own item instead, so 42 pages do not repeat the whole list.
    function renderCatalog() {
        const container = document.getElementById('catalog');
        if (!container || PAGE.pageItem) return;
        const open = Boolean(container.querySelector('details[open]'));
        container.innerHTML = catalogHtml(open);
    }

    function stopFrame(frame) {
        try { frame.contentWindow?.postMessage({ type: 'conch-upgrade', action: 'stop' }, '*'); } catch (_) { /* not loaded */ }
    }

    // A detail view's parts: the text before and after the player, and the player
    // section itself, which survives every re-render.
    function detailParts(container) {
        const parts = container.fxParts;
        if (parts && parts.top.parentNode === container) return parts;
        const top = document.createElement('div'), bottom = document.createElement('div');
        const fx = document.createElement('section');
        fx.className = 'd-section fx-section';
        fx.hidden = true;
        fx.innerHTML = '<h3></h3><div class="fx-slot"></div><p class="fx-state"></p>';
        container.replaceChildren(top, fx, bottom);
        return (container.fxParts = { top, fx, bottom });
    }

    // Shows what the game plays for the item (its own presentation or the default)
    // in the view's player, creating it the first time.
    function showFx(fx, item) {
        let frame = fx.querySelector('iframe');
        if (!item.fx) {
            fx.hidden = true;
            if (frame) stopFrame(frame);
            return;
        }
        fx.hidden = false;
        fx.querySelector('h3').textContent = t(hasOwnFx(item) ? 'feature_fx' : 'fxDefault');
        fx.querySelector('.fx-state').textContent = t('fxApplied');
        if (!frame) {
            frame = document.createElement('iframe');
            frame.className = 'fx-mini-frame';
            frame.allow = 'autoplay';
            frame.loading = 'lazy';
            frame.addEventListener('load', () => {
                frame.dataset.loaded = '1';
                if (frame.dataset.key !== frame.dataset.shown) showFxKey(frame);
            });
            frame.dataset.key = frame.dataset.shown = item.key;
            frame.src = `${FX_EMBED}#${encodeURIComponent(item.key)}`;
            fx.querySelector('.fx-slot').append(frame);
        }
        frame.title = t('fxFrameTitle');
        frame.dataset.key = item.key;
        if (frame.dataset.loaded) showFxKey(frame);
    }

    function showFxKey(frame) {
        if (frame.dataset.shown === frame.dataset.key) return;
        frame.dataset.shown = frame.dataset.key;
        try { frame.contentWindow?.postMessage({ type: 'conch-upgrade', action: 'show', key: frame.dataset.key }, '*'); } catch (_) { /* gone */ }
    }

    // Renders an item into the panel or the sheet body, keeping the synergy filter usable.
    function renderDetail(container, key, extraHtml) {
        const item = BY_KEY[key];
        if (!item) { container.innerHTML = ''; return; }
        const parts = detailParts(container);
        const heading = container.id === 'detailPanel' && key === PAGE.pageItem ? 'h1' : 'h2';
        const [before, after] = detailHtml(item, heading).split(FX_MARK);
        parts.top.innerHTML = before;
        parts.bottom.innerHTML = after + (extraHtml || '');
        showFx(parts.fx, item);
        const filter = container.querySelector('[data-synergy-filter]');
        if (!filter) return;
        const rows = Array.from(container.querySelectorAll('[data-synergy-search]'));
        const empty = container.querySelector('[data-synergy-empty]');
        let composing = false;
        const applyFilter = () => {
            const terms = normalizeSearch(filter.value).split(' ').filter(Boolean);
            let visible = 0;
            for (const row of rows) {
                row.hidden = !terms.every(term => row.dataset.synergySearch.includes(term));
                if (!row.hidden) visible += 1;
            }
            empty.hidden = visible > 0;
        };
        filter.addEventListener('compositionstart', () => { composing = true; });
        filter.addEventListener('compositionend', () => { composing = false; applyFilter(); });
        filter.addEventListener('input', event => {
            if (!composing && !event.isComposing) applyFilter();
        });
    }

    // Wide screens show the pinned or previewed item beside the tiles. On narrow screens
    // the panel is hidden, except on an item page, where it shows that page's item at the
    // top of the page (styles.css): that item is the page's content, also for search
    // engines, which read pages at phone width. Other items still open in the sheet.
    const inlinePageItem = () => (!WIDE.matches && BY_KEY[PAGE.pageItem] ? PAGE.pageItem : null);
    function renderPanel() {
        const inline = inlinePageItem();
        if (!WIDE.matches && !inline) return;
        const key = inline || state.pinned || state.preview || ITEMS.find(item => !isWip(item))?.key;
        const panel = document.getElementById('detailPanel');
        if (panel.dataset.key === key && !panel.dataset.stale) return;
        panel.dataset.key = key || '';
        delete panel.dataset.stale;
        renderDetail(panel, key, inline ? '' : `<p class="panel-hint">${escapeHtml(t('hintWide'))}</p>`);
        panel.scrollTop = 0;
    }

    // ---------- views ----------
    // #fx or #fx/KEY shows the upgrade presentation player; anything else the codex.
    // The 14 MB player loads only the first time the tab opens, and a later item
    // changes only its link fragment, so it never reloads.
    function fxKeyOf(hash) {
        const value = decodeURIComponent(String(hash || '').replace(/^#/, ''));
        if (value !== FX_VIEW && !value.startsWith(FX_VIEW + '/')) return null;
        return value.slice(FX_VIEW.length + 1);
    }
    function showView(view, fxKey) {
        const fx = view === FX_VIEW;
        document.getElementById('codexView').hidden = fx;
        document.getElementById('fxView').hidden = !fx;
        // A hidden player would keep playing its sound.
        if (fx) document.querySelectorAll('.fx-mini-frame').forEach(stopFrame);
        else stopFrame(document.getElementById('fxFrame'));
        document.querySelectorAll('.tab').forEach(tab => {
            if (tab.dataset.view === view) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
        });
        if (!fx) return;
        closeSheet();
        const frame = document.getElementById('fxFrame');
        const target = frame.dataset.src + (fxKey ? `#${encodeURIComponent(fxKey)}` : '');
        if (frame.getAttribute('src') !== target) frame.setAttribute('src', target);
    }
    function route() {
        const fxKey = fxKeyOf(location.hash);
        if (fxKey !== null) { showView(FX_VIEW, fxKey); return true; }
        showView('codex');
        return false;
    }

    // ---------- selection ----------
    // The path is written out: a bare "#KEY" would resolve against <base> (the site root)
    // and turn an en/ or item page's address into the Korean home page's.
    function setHash(key) {
        const url = `${location.pathname}${location.search}${key ? `#${encodeURIComponent(key)}` : ''}`;
        history.replaceState(null, '', url);
    }

    function openSheet(key) {
        const dialog = document.getElementById('detailDialog');
        state.sheetKey = key;
        renderDetail(document.getElementById('dialogBody'), key);
        document.getElementById('dialogBody').scrollTop = 0;
        if (!dialog.open) dialog.showModal();
        markCurrent();
    }

    function closeSheet() {
        const dialog = document.getElementById('detailDialog');
        if (dialog.open) dialog.close();
    }

    // An item page opens its own item without rewriting its address (keepUrl).
    function select(key, keepUrl) {
        if (!BY_KEY[key]) return;
        if (!keepUrl) setHash(key);
        if (WIDE.matches) {
            state.pinned = key;
            state.preview = null;
            renderPanel();
            markCurrent();
        } else {
            openSheet(key);
        }
        updateTitle();
    }

    // ---------- events ----------
    function bindEvents() {
        const groups = document.getElementById('groups');
        groups.addEventListener('click', event => {
            const tile = event.target.closest('.tile');
            if (!tile || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (WIDE.matches && state.pinned === tile.dataset.key) {
                state.pinned = null;
                state.preview = tile.dataset.key;
                setHash(null);
                renderPanel();
                markCurrent();
                updateTitle();
            } else select(tile.dataset.key);
        });
        // Preserve Space activation from the former button-based tiles.
        groups.addEventListener('keydown', event => {
            const tile = event.target.closest('.tile');
            if (!tile || event.key !== ' ' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (!event.repeat) tile.click();
        });
        groups.addEventListener('mouseover', event => {
            if (!WIDE.matches || !HOVER.matches || state.pinned) return;
            const tile = event.target.closest('.tile');
            if (tile && state.preview !== tile.dataset.key) {
                state.preview = tile.dataset.key;
                renderPanel();
            }
        });
        groups.addEventListener('mouseleave', () => {
            if (state.preview) { state.preview = null; renderPanel(); }
        });
        groups.addEventListener('focusin', event => {
            const tile = event.target.closest('.tile');
            if (tile && WIDE.matches && !state.pinned) { state.preview = tile.dataset.key; renderPanel(); }
        });
        groups.addEventListener('focusout', event => {
            if (!groups.contains(event.relatedTarget) && state.preview) { state.preview = null; renderPanel(); }
        });

        // Links inside a detail (origin, evolutions, synergy items) and the copy-link button.
        document.addEventListener('click', event => {
            const stateTab = event.target.closest('[data-golden-state]');
            if (stateTab) {
                const section = stateTab.closest('.d-section');
                const state = stateTab.dataset.goldenState;
                section.querySelectorAll('[data-golden-state]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === stateTab)));
                section.querySelectorAll('[data-golden-list]').forEach(list => { list.hidden = list.dataset.goldenList !== state; });
                return;
            }
            const goto = event.target.closest('[data-goto]');
            if (goto) {
                // A modified click (new tab or window) follows the link to the item's page.
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                select(goto.dataset.goto);
                return;
            }
            const copy = event.target.closest('[data-copy-link]');
            if (copy) {
                // The item's own page, so a shared link shows its name and description.
                const url = new URL(itemHref(copy.dataset.copyLink), document.baseURI).href;
                const done = () => { copy.textContent = t('linkCopied'); setTimeout(() => { copy.textContent = t('copyLink'); }, 1600); };
                if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt(t('copyLink'), url));
                else window.prompt(t('copyLink'), url);
            }
        });

        const dialog = document.getElementById('detailDialog');
        document.getElementById('dialogClose').addEventListener('click', closeSheet);
        dialog.addEventListener('click', event => { if (event.target === dialog) closeSheet(); });
        dialog.addEventListener('close', () => {
            // The close event is queued; another item may already have reopened the sheet.
            if (dialog.open) return;
            state.sheetKey = null;
            document.querySelectorAll('#dialogBody .fx-mini-frame').forEach(stopFrame);
            // Closing the sheet clears an item link, never the upgrade-effects route.
            if (!WIDE.matches && fxKeyOf(location.hash) === null) setHash(null);
            markCurrent();
            updateTitle();
        });

        const search = document.getElementById('searchInput');
        search.addEventListener('input', () => { state.query = search.value; updateFilters(); });
        document.getElementById('searchClear').addEventListener('click', () => {
            search.value = ''; state.query = ''; updateFilters(); search.focus();
        });
        document.getElementById('flagChips').addEventListener('click', event => {
            const chip = event.target.closest('[data-flag]');
            if (!chip) return;
            state.flag = chip.dataset.flag;
            renderFlags();
            updateFilters();
        });

        const filterToggle = document.getElementById('filterToggle');
        const filterPanel = document.getElementById('filterPanel');
        filterToggle.addEventListener('click', () => setFilterPanelOpen(filterPanel.hidden));
        // Chips change in place, so the pressed button keeps its focus.
        filterPanel.addEventListener('click', event => {
            if (event.target.closest('[data-filter-reset]')) {
                state.filters = {};
                filterPanel.querySelectorAll('[data-filter]').forEach(chip => chip.setAttribute('aria-pressed', 'false'));
            } else {
                const chip = event.target.closest('[data-filter]');
                if (!chip) return;
                const chosen = new Set(state.filters[chip.dataset.filter] || []);
                if (chosen.has(chip.dataset.value)) chosen.delete(chip.dataset.value);
                else chosen.add(chip.dataset.value);
                state.filters[chip.dataset.filter] = [...chosen];
                chip.setAttribute('aria-pressed', String(chosen.has(chip.dataset.value)));
            }
            updateFilterToggle();
            updateFilters();
        });
        filterPanel.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            setFilterPanelOpen(false);
            filterToggle.focus();
        });

        // Choosing a language saves it and opens this page in that language; "auto" forgets
        // the choice and keeps the language of the address.
        document.getElementById('languageSelect').addEventListener('change', event => {
            state.language = event.target.value;
            storeLanguage(state.language);
            if (state.language !== 'auto' && state.language !== PAGE_LANG) {
                location.replace(languageUrl(state.language));
                return;
            }
            applyTexts();
            updateLanguageHint();
        });
        // A page restored from the back/forward cache runs no script: apply a choice made since.
        window.addEventListener('pageshow', event => {
            if (!event.persisted || followSavedLanguage()) return;
            applyTexts();
            updateLanguageHint();
        });

        // Crossing the breakpoint moves the current item between the sheet and the panel.
        WIDE.addEventListener('change', () => {
            if (WIDE.matches) {
                if (state.sheetKey) state.pinned = state.sheetKey;
                closeSheet();
                document.getElementById('detailPanel').dataset.stale = '1';
                renderPanel();
            } else if (inlinePageItem()) {
                // An item page's panel turns back into its own item at the top.
                document.getElementById('detailPanel').dataset.stale = '1';
                renderPanel();
            }
            markCurrent();
            updateTitle();
        });

        // A small player reports its height so the frame fits its stage and controls.
        window.addEventListener('message', event => {
            const data = event.data;
            if (!data || data.type !== 'conch-upgrade-size' || !(data.height > 0)) return;
            for (const frame of document.querySelectorAll('.fx-mini-frame')) {
                // The reported height is the page's; the frame's own border comes on top.
                if (frame.contentWindow === event.source) frame.style.height = `${Math.min(Math.ceil(data.height), 1200) + frame.offsetHeight - frame.clientHeight}px`;
            }
        });

        window.addEventListener('hashchange', () => {
            if (route()) return;
            const key = decodeURIComponent(location.hash.slice(1));
            if (BY_KEY[key]) select(key);
        });
    }

    function rerenderAll() {
        applyTexts();
        renderFlags();
        renderFilterPanel();
        renderGroups();
        renderCatalog();
        const panel = document.getElementById('detailPanel');
        panel.dataset.stale = '1';
        renderPanel();
        if (state.sheetKey) renderDetail(document.getElementById('dialogBody'), state.sheetKey);
    }

    // The top bar wraps to two rows on narrow screens; sticky offsets follow its real height.
    function trackTopbarHeight() {
        const topbar = document.querySelector('.topbar');
        let last = '';
        const apply = () => {
            const height = `${Math.ceil(topbar.getBoundingClientRect().height)}px`;
            if (height === last) return;
            last = height;
            document.documentElement.style.setProperty('--topbar-h', height);
        };
        apply();
        // ResizeObserver only reports on rendered frames; the resize event covers viewport changes too.
        if ('ResizeObserver' in window) new ResizeObserver(apply).observe(topbar);
        window.addEventListener('resize', apply);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(apply);
    }

    function init() {
        if (followSavedLanguage()) return;
        trackTopbarHeight();
        bindEvents();
        rerenderAll();
        updateLanguageHint();

        if (route()) return;
        const hashKey = decodeURIComponent(location.hash.slice(1));
        if (BY_KEY[hashKey]) select(hashKey);
        // On a narrow screen the page item is already shown at the top, not in the sheet.
        else if (BY_KEY[PAGE.pageItem] && WIDE.matches) select(PAGE.pageItem, true);
    }

    window.ConchBlessing = {
        getDisplayLanguage: lang,
        select
    };

    // prerender.cjs runs this file in Node with stub globals to write the static pages
    // from the same markup the codex draws; it never starts the page there.
    if (window.CB_PRERENDER) {
        Object.assign(window.CB_PRERENDER, {
            ITEMS, GROUPS, isWip, isPocket, itemSlug, itemHref, homeHref, itemName, itemLabel, itemTitle, effects, localized, t, groupsHtml,
            itemText, catalogHtml, kindText, flagsHtml,
            setLanguage(language) { state.display = language; },
            detailHtml: (item, heading) => detailHtml(item, heading).split(FX_MARK).join(''),
            defaultKey: () => ITEMS.find(item => !isWip(item))?.key
        });
        return;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
