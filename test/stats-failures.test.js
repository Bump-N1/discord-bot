import { afterEach, expect, it, vi } from 'vitest';
import { handleLolCommand } from '../src/commands/lol.js';
import { handleLolChampionCommand } from '../src/commands/lol-champion.js';
import { handleOwCommand } from '../src/commands/ow.js';
import { handleOwHeroCommand } from '../src/commands/ow-hero.js';

afterEach(() => vi.unstubAllGlobals());

it.each([
    ['lol-stats', handleLolCommand],
    ['lol-stats-champion', handleLolChampionCommand],
    ['ow-stats', handleOwCommand],
    ['ow-stats-hero', handleOwHeroCommand]
])(
    '%s は障害時にステータスだけを残し、URL・本文を返信しない',
    async (_name, handle) => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('upstream-content', { status: 503 })));
        const editReply = vi.fn();
        await handle({
            options: {
                getString: () => 'Example#Test',
                getInteger: () => 1
            },
            deferReply: vi.fn(),
            editReply
        });

        expect(editReply).toHaveBeenCalledTimes(1);
        const { content } = editReply.mock.calls[0][0];
        expect(content).toContain('503');
        expect(content).not.toMatch(/https:|upstream-content|Example/);
    }
);

it.each([
    ['LoL', handleLolCommand],
    ['OW', handleOwCommand]
])('%s はJSON解析エラーの本文を返信しない', async (_name, handle) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>upstream-content</html>')));
    const editReply = vi.fn();
    await handle({
        options: { getString: () => 'Example#Test', getInteger: () => 1 },
        deferReply: vi.fn(),
        editReply
    });
    expect(editReply).toHaveBeenCalledWith({
        content: expect.stringMatching(/^取得に失敗しました。\n(Riot|OverFast) APIの応答を読み取れませんでした。$/)
    });
});

it('OWの不正なヒーロー一覧をキャッシュせず次の補完で復旧する', async () => {
    vi.resetModules();
    const { searchOwHeroes } = await import('../src/services/overwatch/ow-service.js');
    const request = vi.fn()
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(Response.json([]))
        .mockResolvedValueOnce(Response.json([null]))
        .mockResolvedValueOnce(Response.json([{ key: 'ana', name: 'Ana' }]));
    vi.stubGlobal('fetch', request);

    for (let attempt = 0; attempt < 3; attempt++) {
        await expect(searchOwHeroes('an')).rejects.toThrow('ヒーロー一覧');
    }
    await expect(searchOwHeroes('an')).resolves.toEqual([{ name: 'Ana', value: 'ana' }]);
    await expect(searchOwHeroes('ana')).resolves.toEqual([{ name: 'Ana', value: 'ana' }]);
    expect(request).toHaveBeenCalledTimes(4);
});
