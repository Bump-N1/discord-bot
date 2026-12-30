import { afterEach, describe, expect, it, vi } from 'vitest';
import { __testables } from '../workers/discord-bot/worker.js';

function getSourceForParser(parser) {
    const source = __testables.SOURCES.find(function(item) {
        return item.parser === parser;
    });

    if (!source) {
        throw new Error('Notification source was not configured for parser.');
    }

    return source;
}

function createFixtureDate() {
    const now = new Date();

    return new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        now.getUTCHours(),
        now.getUTCMinutes(),
        now.getUTCSeconds()
    ));
}

function offsetFixtureDate(baseDate, dayOffset) {
    const date = new Date(baseDate);
    date.setUTCDate(date.getUTCDate() + dayOffset);

    return date;
}

function padFixtureDatePart(value) {
    return String(value).padStart(2, '0');
}

function formatGenshinFixtureDate(date) {
    return `${date.getUTCFullYear()}-${padFixtureDatePart(date.getUTCMonth() + 1)}-${padFixtureDatePart(date.getUTCDate())} ${padFixtureDatePart(date.getUTCHours())}:${padFixtureDatePart(date.getUTCMinutes())}:${padFixtureDatePart(date.getUTCSeconds())}`;
}

function formatOverwatchFixtureDate(date) {
    return `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}

function formatOverwatchEnglishFixtureDate(date) {
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
    }).format(date);
}

function createGenshinOfficialNewsFixture() {
    const source = getSourceForParser(__testables.parseGenshinOfficialNews);
    const baseDate = createFixtureDate();
    const dates = [
        offsetFixtureDate(baseDate, -2),
        baseDate,
        offsetFixtureDate(baseDate, -1)
    ];
    const entries = dates.map(function(date, index) {
        const id = `${date.getTime()}${index}`;

        return {
            iInfoId: id,
            sTitle: `fixture-notice-${id}`,
            dtStartTime: formatGenshinFixtureDate(date)
        };
    });
    const expectedIds = [entries[1].iInfoId, entries[2].iInfoId];

    return {
        response: {
            data: {
                list: entries
            }
        },
        source: {
            ...source,
            maxItems: expectedIds.length
        },
        expectedIds: expectedIds
    };
}

function createOverwatchJapanesePatchFixture(date) {
    const formattedDate = formatOverwatchFixtureDate(date);

    return {
        date: formattedDate,
        title: `${formattedDate} 配信パッチ内容のお知らせ`
    };
}

function createOverwatchEnglishPatchHtml(date) {
    return `<div>Overwatch 2 Retail Patch Notes - ${formatOverwatchEnglishFixtureDate(date)}</div>`;
}

function createOverwatchStructuredPatchFixture() {
    const source = getSourceForParser(__testables.parseOverwatchPatchNotes);
    const latestPatchDate = createFixtureDate();
    const previousPatchDate = offsetFixtureDate(latestPatchDate, -7);
    const patchNotes = [latestPatchDate, previousPatchDate].map(function(patchDate) {
        const publishedDate = offsetFixtureDate(patchDate, -1);
        const formattedPatchDate = formatOverwatchFixtureDate(patchDate);
        const sourceTitle = `[オーバーウォッチ] ${formattedPatchDate}配信パッチ内容のおしらせ`;
        const title = `[オーバーウォッチ] ${formattedPatchDate}配信パッチ内容`;

        return {
            title: title,
            id: `${formattedPatchDate}:${title}`,
            html: [
                `<div class="PatchNotes-patch" id="patch-${publishedDate.toISOString().slice(0, 10)}">`,
                `<div class="PatchNotes-date">${formatOverwatchFixtureDate(publishedDate)}</div>`,
                `<h3 class="PatchNotes-patchTitle">${sourceTitle}</h3>`,
                '</div>'
            ].join('')
        };
    });

    return {
        source: source,
        html: patchNotes.map(function(patchNote) {
            return patchNote.html;
        }).join(''),
        expectedPatchNotes: patchNotes.map(function(patchNote) {
            return {
                id: patchNote.id,
                title: patchNote.title,
                url: source.url
            };
        })
    };
}

const createPoe2Fixture = (kinds = ['ホットフィックス', 'パッチノート']) => {
    const source = getSourceForParser(__testables.parsePoe2PatchNotes);
    const data = kinds.map((kind, index) => ({
        type: 'patch_notes', locale: 'ja_JP', id: 500 - index, title: '1.2.3 ' + kind,
        createTime: offsetFixtureDate(createFixtureDate(), -index).toISOString()
    }));
    const expectedNotes = data.map(post => ({
        title: post.title, url: 'https://pathofexile2.com/jp/community/post/' + post.id
    }));
    return { source, data, text: JSON.stringify({ data }), expectedNotes };
};

function createGenshinArticleFixture(source, externalUrl) {
    const date = createFixtureDate();
    const id = String(date.getTime());

    return {
        iInfoId: id,
        sTitle: `fixture-notice-${id}`,
        sUrl: externalUrl,
        dtStartTime: formatGenshinFixtureDate(date),
        sIntro: `fixture-content-${id}`,
        categoryName: source.categoryName
    };
}

function createFf14MaintenanceFixture(isEmergency) {
    const source = getSourceForParser(__testables.parseFf14WorldMaintenance);
    const articleId = `fixture-${createFixtureDate().getTime()}`;
    const maintenanceType = isEmergency ? '緊急メンテナンス作業' : 'メンテナンス作業';
    const title = `全ワールド ${maintenanceType}のお知らせ`;
    const path = `/lodestone/news/detail/${articleId}`;

    return {
        source: source,
        title: title,
        url: new URL(path, source.url).href,
        html: `<a href="${path}">[続報] ${title}</a>`
    };
}

describe('patch note Worker', function() {
    afterEach(function() {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('FF14メンテナンスは他の通知元より先に確認する', function() {
        expect(__testables.SOURCES[0].game).toBe('FF14_MAINTENANCE');
    });

    it('OW は同じURLのページ更新でもID差分で再通知できる', function() {
        const source = getSourceForParser(__testables.parseOverwatchPatchNotes);
        const date = createFixtureDate();
        const patchNote = __testables.applySourceDedupeOptions(source, {
            id: `fixture-patch-${date.getTime()}`,
            url: source.url
        });

        expect(__testables.getStoredPatchNoteIds(patchNote)).toEqual([
            `id:${patchNote.id}`
        ]);
        expect(__testables.isPostedPatchNote(new Set([
            `url:${source.url}`
        ]), patchNote)).toBe(false);
    });

    it('OW の日本語と英語の同一ページ更新から最新日付を拾う', async function() {
        const source = getSourceForParser(__testables.parseOverwatchPatchNotes);
        const latestDate = createFixtureDate();
        const japanesePatch = createOverwatchJapanesePatchFixture(latestDate);
        const html = [
            createOverwatchEnglishPatchHtml(offsetFixtureDate(latestDate, -1)),
            `<div>${japanesePatch.title}</div>`
        ].join('');

        const result = await __testables.parseOverwatchPatchNotes(html, source.url);

        expect(result).toEqual([expect.objectContaining({
            id: `${japanesePatch.date}:${japanesePatch.title}`,
            title: japanesePatch.title,
            url: source.url
        })]);
    });

    it('OWは日本語の配信日を優先し、英語ページの日付から別通知を作らない', async function() {
        const source = getSourceForParser(__testables.parseOverwatchPatchNotes);
        const releaseDate = createFixtureDate();
        const publishedDate = offsetFixtureDate(releaseDate, -1);
        const formattedReleaseDate = formatOverwatchFixtureDate(releaseDate);
        const formattedPublishedDate = formatOverwatchFixtureDate(publishedDate);
        const japanesePatch = createOverwatchJapanesePatchFixture(releaseDate);
        const englishPublishedDate = formatOverwatchEnglishFixtureDate(publishedDate);
        const requests = [];

        vi.stubGlobal('fetch', async (url, options) => {
            const requestUrl = String(url);
            requests.push({
                url: requestUrl,
                options: options
            });

            const body = requestUrl.includes('/en-us/')
                ? `<div class="PatchNotes-patch"><h3 class="PatchNotes-patchTitle">Overwatch Retail Patch Notes – ${englishPublishedDate}</h3></div>`
                : [
                    `<div class="PatchNotes-page-date">${formattedPublishedDate}</div>`,
                    '<div class="PatchNotes-patch PatchNotes-live">',
                    `<div class="PatchNotes-date">${formattedPublishedDate}</div>`,
                    `<h3 class="PatchNotes-patchTitle">${japanesePatch.title}</h3>`,
                    '</div>'
                ].join('');

            return {
                ok: true,
                text: async () => body
            };
        });

        const html = await __testables.fetchSourceText(source);
        const result = await __testables.parseOverwatchPatchNotes(html, source.url);
        const expectedTitle = `[オーバーウォッチ] ${formattedReleaseDate}配信パッチ内容`;

        expect(result).toEqual([expect.objectContaining({
            id: `${formattedReleaseDate}:${expectedTitle}`,
            title: expectedTitle,
            url: source.url
        })]);
        const expectedRequestUrls = [source.url].concat(source.supplementalUrls || []);
        expect(requests.map((request) => request.url)).toEqual(expectedRequestUrls);

        for (const request of requests) {
            expect(request.options.cache).toBe('no-store');
            expect(request.options.cf).toBeUndefined();
        }
    });

    it('PoE2はコミュニティ一覧のCDNキャッシュを回避して最新記事を拾う', async function() {
        const fixture = createPoe2Fixture(['コンテンツアップデート']);
        const requests = [];

        vi.stubGlobal('fetch', async function(url, options) {
            requests.push({
                url: String(url),
                options: options
            });

            return {
                ok: true,
                text: async function() {
                    return fixture.text;
                }
            };
        });

        const html = await __testables.fetchSourceText(fixture.source);
        const result = await __testables.parsePoe2PatchNotes(html, fixture.source.url, fixture.source.game, fixture.source);

        expect(result).toEqual([expect.objectContaining({
            id: fixture.expectedNotes[0].url,
            title: fixture.expectedNotes[0].title,
            url: fixture.expectedNotes[0].url
        })]);
        expect(requests).toHaveLength(1 + (fixture.source.supplementalUrls || []).length);
        expect(requests[0].url).toBe(fixture.source.url);
        expect(new URL(fixture.source.url).searchParams.get('tags[]')).toBe('patch-notes');
        expect(requests[0].options.cache).toBe('no-store');
        expect(requests[0].options.cf).toBeUndefined();
    });

    it('ヘッダー受信後に本文が止まっても取得を打ち切る', async () => {
        vi.useFakeTimers();
        try {
            vi.stubGlobal('fetch', async (_, { signal }) => ({
                ok: true,
                text: () => new Promise((_, reject) => {
                    signal.addEventListener('abort', () => reject(signal.reason));
                })
            }));
            const source = { ...__testables.SOURCES[0], fetchAttempts: 1 };
            const check = expect(__testables.fetchSourceText(source)).rejects.toThrow('timeout after 10000ms');
            await vi.advanceTimersByTimeAsync(10000);
            await check;
        } finally {
            vi.useRealTimers();
        }
    });

    it('全通知元の一覧取得でCDNキャッシュを回避する', async function() {
        const requests = [];

        vi.stubGlobal('fetch', async function(url, options) {
            requests.push({
                url: String(url),
                options: options
            });

            return {
                ok: true,
                text: async function() {
                    return '';
                }
            };
        });

        for (const source of __testables.SOURCES) {
            await __testables.fetchSourceText(source);
        }

        const expectedRequestUrls = __testables.SOURCES.reduce(function(urls, source) {
            return urls.concat([source.url], source.supplementalUrls || []);
        }, []);

        expect(requests.map(function(request) {
            return request.url;
        })).toEqual(expectedRequestUrls);

        for (const request of requests) {
            expect(request.options.cache).toBe('no-store');
            expect(request.options.cf).toBeUndefined();
        }
    });

    it('原神APIの外部sUrlでも公式記事URLを優先する', function() {
        const source = getSourceForParser(__testables.parseGenshinOfficialNews);
        const externalUrl = new URL(`/external-video/${createFixtureDate().getTime()}`, 'https://example.test').href;
        const article = createGenshinArticleFixture(source, externalUrl);
        const result = __testables.parseGenshinContentListApi(JSON.stringify({
            data: {
                list: [article]
            }
        }), source);

        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({
            id: article.iInfoId,
            title: article.sTitle,
            category: source.categoryName
        });
        expect(result[0].url).not.toBe(externalUrl);
        expect(new URL(result[0].url).pathname).toContain(article.iInfoId);
    });

    it('原神は公式APIの複数記事を公開日時順に保持する', async function() {
        const fixture = createGenshinOfficialNewsFixture();
        const result = await __testables.parseGenshinOfficialNews(
            JSON.stringify(fixture.response),
            fixture.source.url,
            fixture.source.game,
            fixture.source
        );

        expect(result.map(function(item) {
            return item.id;
        })).toEqual(fixture.expectedIds);
    });
    it('FF14メンテナンスは通常・緊急を拾い、アプリ系は除外する', function() {
        const normalMaintenance = createFf14MaintenanceFixture(false);
        const emergencyMaintenance = createFf14MaintenanceFixture(true);

        expect(__testables.isFf14MaintenanceNewsTitle(normalMaintenance.title)).toBe(true);
        expect(__testables.isFf14MaintenanceNewsTitle(emergencyMaintenance.title)).toBe(true);
        expect(__testables.isFf14MaintenanceNewsTitle('コンパニオンアプリ 緊急メンテナンス作業のお知らせ')).toBe(false);
    });

    it('FF14通常メンテは記事詳細取得に失敗しても一覧タイトルで通知対象を作る', async function() {
        const fixture = createFf14MaintenanceFixture(false);

        vi.stubGlobal('fetch', async function() {
            throw new Error('network timeout');
        });

        const result = await __testables.parseFf14WorldMaintenance(fixture.html, fixture.source.url);

        expect(result).toEqual([
            expect.objectContaining({
                id: fixture.url,
                title: fixture.title,
                url: fixture.url
            })
        ]);
    });

    it('FF14メンテナンスは初回でも最新1件を通知し、現行一覧を重複防止用に保存する', async function() {
        const source = __testables.SOURCES.find(function(item) {
            return item.game === 'FF14_MAINTENANCE';
        });
        const patchNotes = ['latest', 'older'].map(function(revision) {
            return {
                id: 'test-' + revision,
                title: 'test maintenance ' + revision,
                description: 'test description ' + revision,
                date: '',
                url: 'https://example.test/maintenance/' + revision,
                imageUrl: ''
            };
        });
        const values = new Map();
        const posts = [];
        const env = {
            PATCHNOTE_KV: {
                get: async function(key) {
                    return values.get(key) || null;
                },
                put: async function(key, value) {
                    values.set(key, value);
                }
            }
        };

        vi.stubGlobal('fetch', async function(_input, options) {
            posts.push(JSON.parse(options.body));
            return new Response('', { status: 200 });
        });

        const results = [];
        await __testables.processPatchNotes(
            env,
            source,
            'https://discord.test/webhook',
            patchNotes,
            results
        );

        expect(posts).toHaveLength(1);
        expect(posts[0].embeds[0].description).toContain(patchNotes[0].title);
        expect(results).toEqual([
            expect.objectContaining({
                game: 'FF14_MAINTENANCE',
                status: 'posted',
                url: patchNotes[0].url
            })
        ]);
        expect(JSON.parse(values.get('posted:FF14_MAINTENANCE'))).toEqual(
            patchNotes.flatMap(__testables.getStoredPatchNoteIds)
        );
    });

    it('FF14メンテナンスは送信前に記録された最新履歴を1回だけ再送する', async function() {
        const source = __testables.SOURCES.find(function(item) {
            return item.game === 'FF14_MAINTENANCE';
        });
        const patchNotes = ['latest', 'older'].map(function(revision) {
            return {
                id: 'test-' + revision,
                title: 'test maintenance ' + revision,
                description: '',
                date: '',
                url: 'https://example.test/maintenance/' + revision,
                imageUrl: ''
            };
        });
        const values = new Map([
            [
                'posted:FF14_MAINTENANCE',
                JSON.stringify(patchNotes.flatMap(__testables.getStoredPatchNoteIds))
            ]
        ]);
        const posts = [];
        const env = {
            PATCHNOTE_KV: {
                get: async function(key) {
                    return values.get(key) || null;
                },
                put: async function(key, value) {
                    values.set(key, value);
                }
            }
        };

        vi.stubGlobal('fetch', async function(_input, options) {
            posts.push(JSON.parse(options.body));
            return new Response('', { status: 200 });
        });

        const results = [];
        await __testables.processPatchNotes(
            env,
            source,
            'https://discord.test/webhook',
            patchNotes,
            results
        );

        expect(posts).toHaveLength(1);
        expect(posts[0].embeds[0].description).toContain(patchNotes[0].title);
        expect(results).toEqual([
            expect.objectContaining({
                game: 'FF14_MAINTENANCE',
                status: 'posted',
                url: patchNotes[0].url
            })
        ]);
        expect(JSON.parse(values.get('delivered:FF14_MAINTENANCE'))).toEqual(
            __testables.getStoredPatchNoteIds(patchNotes[0])
        );

        const secondResults = [];
        await __testables.processPatchNotes(
            env,
            source,
            'https://discord.test/webhook',
            patchNotes,
            secondResults
        );

        expect(posts).toHaveLength(1);
        expect(secondResults).toEqual([
            expect.objectContaining({
                game: 'FF14_MAINTENANCE',
                status: 'no_update'
            })
        ]);
    });

    it('FF14メンテナンス取得失敗はDiscord通知せず、復旧後も通常通知を続ける', async () => {
        const source = __testables.SOURCES.find(function(item) {
            return item.game === 'FF14_MAINTENANCE';
        });
        const originalParser = source.parser;
        const originalFetchAttempts = source.fetchAttempts;
        const originalRetryWaitMilliseconds = source.fetchRetryWaitMilliseconds;
        const values = new Map();
        const webhookPosts = [];
        let sourceAvailable = false;
        let sourceRequestCount = 0;
        source.fetchAttempts = 4;
        source.fetchRetryWaitMilliseconds = 0;

        const env = {
            DISCORD_MAINTENANCE_FF14: 'https://discord.test/webhook',
            PATCHNOTE_KV: {
                get: async function(key) {
                    return values.get(key) || null;
                },
                put: async function(key, value) {
                    values.set(key, value);
                },
                delete: async function(key) {
                    values.delete(key);
                }
            }
        };

        vi.stubGlobal('fetch', async function(input, options) {
            if (String(input).startsWith('https://discord.test/')) {
                webhookPosts.push(JSON.parse(options.body));
                return new Response('', { status: 200 });
            }

            sourceRequestCount += 1;
            return sourceAvailable
                ? new Response('synthetic source response', { status: 200 })
                : new Response('', { status: 503 });
        });

        try {
            const firstResults = await __testables.runPatchNoteChecks(env);
            const secondResults = await __testables.runPatchNoteChecks(env);
            const alertCount = () => {
                return webhookPosts.filter(function(payload) {
                    return payload.embeds[0].description.includes('⚠️ FF14メンテナンス情報を取得できません');
                }).length;
            };

            expect(firstResults).toContainEqual(expect.objectContaining({
                game: 'FF14_MAINTENANCE',
                status: 'error',
                message: expect.stringContaining('source fetch failed (FF14_MAINTENANCE):')
            }));
            expect(secondResults).toContainEqual(expect.objectContaining({
                game: 'FF14_MAINTENANCE',
                status: 'error',
                message: expect.stringContaining('source fetch failed (FF14_MAINTENANCE):')
            }));
            expect(sourceRequestCount).toBe(8);
            expect(alertCount()).toBe(0);

            sourceAvailable = true;
            const emptyResults = await __testables.runPatchNoteChecks(env);

            expect(emptyResults).toContainEqual(expect.objectContaining({
                game: 'FF14_MAINTENANCE',
                status: 'error',
                message: 'latest patch note was not found'
            }));
            expect(alertCount()).toBe(0);

            source.parser = async () => {
                return [{
                    id: 'synthetic-maintenance',
                    title: 'Synthetic maintenance',
                    description: '',
                    date: '',
                    url: 'https://example.test/maintenance/synthetic',
                    imageUrl: ''
                }];
            };
            const recoveredResults = await __testables.runPatchNoteChecks(env);

            expect(recoveredResults).toContainEqual(expect.objectContaining({
                game: 'FF14_MAINTENANCE',
                status: 'posted',
                url: 'https://example.test/maintenance/synthetic'
            }));

            sourceAvailable = false;
            await __testables.runPatchNoteChecks(env);

            expect(alertCount()).toBe(0);
            expect(sourceRequestCount).toBe(15);
        } finally {
            source.parser = originalParser;
            source.fetchAttempts = originalFetchAttempts;

            if (originalRetryWaitMilliseconds === undefined) {
                delete source.fetchRetryWaitMilliseconds;
            } else {
                source.fetchRetryWaitMilliseconds = originalRetryWaitMilliseconds;
            }
        }
    });

    it('全通知元は公式URLと複数件取得の要件を持つ', function() {
        const allowedHosts = new Set([
            'jp.finalfantasyxiv.com',
            'www.leagueoflegends.com',
            'teamfighttactics.leagueoflegends.com',
            'overwatch.blizzard.com',
            'pathofexile2.com',
            'sg-public-api-static.hoyoverse.com',
            'genshin.hoyoverse.com'
        ]);

        expect(__testables.SOURCES).toHaveLength(8);

        for (const source of __testables.SOURCES) {
            expect(source.displayName).toBeTruthy();
            expect(source.forceFreshFetch).toBe(true);
            expect(source.checkMultiple).toBe(true);
            expect(source.maxItems).toBeGreaterThan(0);
            expect(source.rssFallbackUrl).toBeUndefined();
            expect(allowedHosts.has(new URL(source.url).hostname)).toBe(true);

            for (const fallbackUrl of source.fallbackUrls || []) {
                expect(allowedHosts.has(new URL(fallbackUrl).hostname)).toBe(true);
            }

            for (const supplementalUrl of source.supplementalUrls || []) {
                expect(allowedHosts.has(new URL(supplementalUrl).hostname)).toBe(true);
            }
        }
    });

    it('通知元の一覧取得は接続上限内に収まる再試行回数にする', function() {
        const ff14Maintenance = __testables.SOURCES.find(function(source) {
            return source.game === 'FF14_MAINTENANCE';
        });
        const lol = __testables.SOURCES.find(function(source) {
            return source.game === 'LoL';
        });

        expect(__testables.getSourceFetchOptions(lol).attempts).toBe(2);
        expect(__testables.getSourceFetchOptions(ff14Maintenance).attempts).toBe(3);
    });

    it('全通知元の取得失敗はDiscord通知も失敗通知用KVアクセスも発生させない', async () => {
        const sourceConfigs = __testables.SOURCES.map((source) => ({
            source: source,
            fetchAttempts: source.fetchAttempts,
            fetchRetryWaitMilliseconds: source.fetchRetryWaitMilliseconds
        }));
        const webhookPosts = [];
        const kv = {
            get: vi.fn(async () => null),
            put: vi.fn(async () => {}),
            delete: vi.fn(async () => {})
        };
        const env = { PATCHNOTE_KV: kv };

        for (const { source } of sourceConfigs) {
            env[source.webhookEnvName] = `https://discord.test/${source.game}`;
            source.fetchAttempts = 1;
            source.fetchRetryWaitMilliseconds = 0;
        }

        vi.stubGlobal('fetch', async (input, options) => {
            if (String(input).startsWith('https://discord.test/')) {
                webhookPosts.push({ input: String(input), body: options.body });
                return new Response(null, { status: 204 });
            }

            return new Response(null, { status: 503 });
        });

        try {
            const results = await __testables.runPatchNoteChecks(env);
            const sourceErrors = results.filter((result) => result.status === 'error');

            expect(sourceErrors).toHaveLength(__testables.SOURCES.length);
            expect(sourceErrors.every((result) => result.alertStatus === 'disabled')).toBe(true);
            expect(webhookPosts).toEqual([]);
            expect(kv.get).not.toHaveBeenCalled();
            expect(kv.put).not.toHaveBeenCalled();
            expect(kv.delete).not.toHaveBeenCalled();
        } finally {
            for (const config of sourceConfigs) {
                if (config.fetchAttempts === undefined) {
                    delete config.source.fetchAttempts;
                } else {
                    config.source.fetchAttempts = config.fetchAttempts;
                }

                if (config.fetchRetryWaitMilliseconds === undefined) {
                    delete config.source.fetchRetryWaitMilliseconds;
                } else {
                    config.source.fetchRetryWaitMilliseconds = config.fetchRetryWaitMilliseconds;
                }
            }
        }
    });

    it('通知元の確認は同時に2件までに制限して結果順を保持する', async function() {
        const items = Array.from({ length: 6 }, function(_value, index) {
            return index;
        });
        let activeCount = 0;
        let maxActiveCount = 0;

        const results = await __testables.mapWithConcurrency(items, 2, async function(item) {
            activeCount += 1;
            maxActiveCount = Math.max(maxActiveCount, activeCount);
            await new Promise(function(resolve) {
                setTimeout(resolve, 5);
            });
            activeCount -= 1;
            return item * 2;
        });

        expect(maxActiveCount).toBe(2);
        expect(results).toEqual(items.map(function(item) {
            return item * 2;
        }));
    });

    it('一覧取得が全て失敗した場合は実際の取得エラーを返す', async function() {
        const fixtureId = createFixtureDate().getTime();
        const source = {
            game: `fixture-${fixtureId}`,
            url: `https://example.test/source/${fixtureId}`,
            forceFreshFetch: true,
            fetchAttempts: 1,
            fetchRetryWaitMilliseconds: 0
        };

        vi.stubGlobal('fetch', async function() {
            return new Response(null, { status: 503 });
        });

        await expect(__testables.fetchSourceText(source)).rejects.toThrow(
            `source fetch failed (${source.game}): fetch failed: 503 ${source.url}`
        );
    });

    it('OWは掲載日と配信日の異なる公式記事を配信日ごとに一件だけ解析し、掲載日は通知に含めない', async function() {
        const fixture = createOverwatchStructuredPatchFixture();
        const result = await __testables.parseOverwatchPatchNotes(
            fixture.html,
            fixture.source.url,
            fixture.source.game,
            fixture.source
        );

        expect(result).toEqual(fixture.expectedPatchNotes.map(function(patchNote) {
            return expect.objectContaining(patchNote);
        }));
        expect(result.every(function(patchNote) {
            return !Object.hasOwn(patchNote, 'date');
        })).toBe(true);
    });

    it('OWは一覧見出しと掲載日を配信日として誤検出せず、配信日だけを通知する', async () => {
        const source = {
            ...getSourceForParser(__testables.parseOverwatchPatchNotes),
            postLatestOnFirstRun: true
        };
        const releaseDate = createFixtureDate();
        const publishedDate = offsetFixtureDate(releaseDate, -1);
        const formattedReleaseDate = formatOverwatchFixtureDate(releaseDate);
        const formattedPublishedDate = formatOverwatchFixtureDate(publishedDate);
        const releaseTitle = `[オーバーウォッチ] ${formattedReleaseDate}配信パッチ内容`;
        const html = [
            '<h1>オーバーウォッチ</h1>',
            `<div class="PatchNotes-page-date">${formattedPublishedDate}</div>`,
            '<div class="PatchNotes-patch PatchNotes-live">',
            `<div class="PatchNotes-date">${formattedPublishedDate}</div>`,
            `<h3 class="PatchNotes-patchTitle">${releaseTitle}のおしらせ</h3>`,
            '</div>'
        ].join('');
        const patchNotes = await __testables.parseOverwatchPatchNotes(
            html,
            source.url,
            source.game,
            source
        );
        const values = new Map();
        const posts = [];
        const env = {
            PATCHNOTE_KV: {
                get: async (key) => values.get(key) || null,
                put: async (key, value) => values.set(key, value)
            }
        };

        vi.stubGlobal('fetch', async (_input, options) => {
            posts.push(JSON.parse(options.body));
            return new Response('', { status: 200 });
        });

        expect(patchNotes.map((patchNote) => patchNote.title)).toEqual([releaseTitle]);

        const results = [];
        await __testables.processPatchNotes(
            env,
            source,
            'https://discord.test/ow-webhook',
            patchNotes,
            results
        );

        expect(posts).toHaveLength(1);
        expect(posts[0].embeds[0].description).toContain(`**${releaseTitle}**`);
        expect(posts[0].embeds[0].description).not.toContain(formattedPublishedDate);
        expect(results).toEqual([expect.objectContaining({
            game: 'OW',
            status: 'posted',
            title: releaseTitle
        })]);
    });

    it('OWは構造化記事があっても独立した平文更新を残し、誤った掲載日は通知しない', async () => {
        const source = {
            ...getSourceForParser(__testables.parseOverwatchPatchNotes),
            postLatestOnFirstRun: true
        };
        const releaseDate = createFixtureDate();
        const publishedDate = offsetFixtureDate(releaseDate, -1);
        const textOnlyReleaseDate = offsetFixtureDate(releaseDate, 1);
        const formattedReleaseDate = formatOverwatchFixtureDate(releaseDate);
        const formattedPublishedDate = formatOverwatchFixtureDate(publishedDate);
        const formattedTextOnlyReleaseDate = formatOverwatchFixtureDate(textOnlyReleaseDate);
        const structuredTitle = `[オーバーウォッチ] ${formattedReleaseDate}配信パッチ内容`;
        const textOnlyTitle = `[オーバーウォッチ] ${formattedTextOnlyReleaseDate}配信パッチ内容`;
        const html = [
            '<h1>オーバーウォッチ</h1>',
            `<div class="PatchNotes-page-date">${formattedPublishedDate}</div>`,
            '<div class="PatchNotes-patch PatchNotes-live">',
            `<div class="PatchNotes-date">${formattedPublishedDate}</div>`,
            `<h3 class="PatchNotes-patchTitle">${structuredTitle}のおしらせ</h3>`,
            '</div>',
            `<div>${textOnlyTitle}のおしらせ</div>`
        ].join('');
        const patchNotes = await __testables.parseOverwatchPatchNotes(
            html,
            source.url,
            source.game,
            source
        );
        const values = new Map();
        const posts = [];
        const env = {
            PATCHNOTE_KV: {
                get: async (key) => values.get(key) || null,
                put: async (key, value) => values.set(key, value)
            }
        };

        vi.stubGlobal('fetch', async (_input, options) => {
            posts.push(JSON.parse(options.body));
            return new Response('', { status: 200 });
        });

        expect(patchNotes.map((patchNote) => patchNote.title)).toEqual([
            textOnlyTitle,
            structuredTitle
        ]);

        const results = [];
        await __testables.processPatchNotes(
            env,
            source,
            'https://discord.test/ow-webhook',
            patchNotes,
            results
        );

        expect(posts).toHaveLength(1);
        expect(posts[0].embeds[0].description).toContain(`**${textOnlyTitle}**`);
        expect(posts[0].embeds[0].description).not.toContain(formattedPublishedDate);
        expect(results).toEqual([expect.objectContaining({
            game: 'OW',
            status: 'posted',
            title: textOnlyTitle
        })]);
    });

    it('PoE2は公式コミュニティのホットフィックスも通知対象にする', async function() {
        const fixture = createPoe2Fixture();
        const result = await __testables.parsePoe2PatchNotes(
            fixture.text,
            fixture.source.url,
            fixture.source.game,
            fixture.source
        );

        expect(result.map(function(item) {
            return {
                title: item.title,
                url: item.url
            };
        })).toEqual(fixture.expectedNotes);
    });

    it('PoE2は旧一覧から最新1件だけ移行し、固定記事・重複・別言語・失敗復旧を処理する', async () => {
        const { source, data } = createPoe2Fixture();
        const values = new Map([['source-state:PoE2', JSON.stringify({
            schemaVersion: 1, initialized: true, observedIds: ['id:https://jp.pathofexile.com/forum/view-thread/1']
        })]]);
        const env = {
            [source.webhookEnvName]: 'https://discord.test/poe2',
            PATCHNOTE_KV: {
                get: async key => values.get(key),
                put: async (key, value) => values.set(key, value),
                delete: async key => values.delete(key)
            }
        };
        const posts = [];
        let failure = false;
        const newer = { ...data[0], id: 901, createTime: offsetFixtureDate(createFixtureDate(), 1).toISOString() };
        const entries = [data[1], data[0], data[0], null, { ...newer, type: 'text' }, { ...newer, locale: 'en_US' }];
        vi.stubGlobal('fetch', async (url, options) => {
            if (String(url) === source.url) return Response.json({ data: entries });
            expect(String(url)).toBe(env[source.webhookEnvName]);
            posts.push(JSON.parse(options.body).embeds[0].url);
            return new Response(failure ? 'synthetic-private-value' : null, { status: failure ? 500 : 204 });
        });
        const check = async () => (await __testables.runPatchNoteChecks(env)).find(r => r.game === source.game);
        expect((await check()).status).toBe('posted');
        expect((await check()).status).toBe('no_update');
        entries.push(newer);
        failure = true;
        const failed = await check();
        expect(failed.status).toBe('post_failed_retry_pending');
        expect(failed.message).not.toContain('synthetic-private-value');
        failure = false;
        expect((await check()).status).toBe('posted');
        expect((await check()).status).toBe('no_update');
        expect(posts.map(url => new URL(url).pathname)).toEqual([
            '/jp/community/post/500', '/jp/community/post/901', '/jp/community/post/901'
        ]);
    });

    it('Discord送信失敗は監視Webhookへ一度だけ知らせ、成功後の再発は再通知する', async function() {
        const source = __testables.SOURCES.find(function(item) {
            return item.game === 'LoL';
        });
        const originalParser = source.parser;
        const originalPostLatestOnFirstRun = source.postLatestOnFirstRun;
        const values = new Map();
        const alertPosts = [];
        let sourceWebhookAvailable = false;
        let revision = 1;
        source.postLatestOnFirstRun = true;
        source.parser = async function() {
            return [{
                id: 'synthetic-delivery-' + revision,
                title: 'Synthetic delivery notification',
                description: '',
                date: '',
                url: 'https://example.test/notification/' + revision,
                imageUrl: ''
            }];
        };

        const env = {
            DISCORD_WEBHOOK_URL_LOL: 'https://discord.test/source-webhook',
            DISCORD_ALERT_WEBHOOK_URL: 'https://discord.test/alert-webhook',
            PATCHNOTE_KV: {
                get: async function(key) {
                    return values.get(key) || null;
                },
                put: async function(key, value) {
                    values.set(key, value);
                },
                delete: async function(key) {
                    values.delete(key);
                }
            }
        };

        vi.stubGlobal('fetch', async function(input, options) {
            const requestUrl = String(input);

            if (requestUrl.startsWith('https://discord.test/alert-webhook')) {
                alertPosts.push(JSON.parse(options.body));
                return new Response(null, { status: 204 });
            }

            if (requestUrl.startsWith('https://discord.test/source-webhook')) {
                return sourceWebhookAvailable
                    ? new Response(null, { status: 204 })
                    : new Response('', { status: 500 });
            }

            return new Response('synthetic source list', { status: 200 });
        });

        try {
            const firstResults = await __testables.runPatchNoteChecks(env);
            const secondResults = await __testables.runPatchNoteChecks(env);

            expect(firstResults).toContainEqual(expect.objectContaining({
                game: 'LoL',
                status: 'post_failed_retry_pending',
                alertStatus: 'sent'
            }));
            expect(secondResults).toContainEqual(expect.objectContaining({
                game: 'LoL',
                status: 'post_failed_retry_pending',
                alertStatus: 'already_notified'
            }));
            expect(alertPosts).toHaveLength(1);

            sourceWebhookAvailable = true;
            const recoveredResults = await __testables.runPatchNoteChecks(env);

            expect(recoveredResults).toContainEqual(expect.objectContaining({
                game: 'LoL',
                status: 'posted'
            }));
            expect(values.has('delivery-failure-alert:LoL')).toBe(false);

            revision = 2;
            sourceWebhookAvailable = false;
            const recurringFailureResults = await __testables.runPatchNoteChecks(env);

            expect(recurringFailureResults).toContainEqual(expect.objectContaining({
                game: 'LoL',
                status: 'post_failed_retry_pending',
                alertStatus: 'sent'
            }));
            expect(alertPosts).toHaveLength(2);
        } finally {
            source.parser = originalParser;

            if (originalPostLatestOnFirstRun === undefined) {
                delete source.postLatestOnFirstRun;
            } else {
                source.postLatestOnFirstRun = originalPostLatestOnFirstRun;
            }
        }
    });
    it('通常通知は青、FF14メンテナンスだけ赤にする', function() {
        expect(__testables.getDiscordPresentation('Genshin_NOTICE').color).toBe(0x5865F2);
        expect(__testables.getDiscordPresentation('Genshin_NEWS').color).toBe(0x5865F2);
        expect(__testables.getDiscordPresentation('FF14').color).toBe(0x5865F2);
        expect(__testables.getDiscordPresentation('FF14_MAINTENANCE').color).toBe(0xE53935);
    });

    it('URL重複判定はutmを無視する', function() {
        const unique = __testables.uniquePatchNotes([
            {
                id: '',
                url: 'https://example.com/article?utm_source=x'
            },
            {
                id: '',
                url: 'https://example.com/article'
            }
        ]);

        expect(unique).toHaveLength(1);
    });

    it('OWは英語見出しの日付だけでは配信通知を作らない', async function() {
        const source = getSourceForParser(__testables.parseOverwatchPatchNotes);
        const releaseDate = createFixtureDate();
        const publishedDate = offsetFixtureDate(releaseDate, -1);
        const html = [
            '<div class="PatchNotes-patch PatchNotes-live">',
            '<div class="anchor" id="patch-' + publishedDate.toISOString().slice(0, 10) + '"></div>',
            '<div class="PatchNotes-labels"><div class="PatchNotes-date">' + formatOverwatchEnglishFixtureDate(publishedDate) + '</div></div>',
            '<h3 class="PatchNotes-patchTitle">Overwatch Patch Notes – ' + formatOverwatchEnglishFixtureDate(releaseDate) + '</h3>',
            '</div>'
        ].join('');

        const result = await __testables.parseOverwatchPatchNotes(
            html,
            source.url
        );

        expect(result).toBeNull();
    });
});
