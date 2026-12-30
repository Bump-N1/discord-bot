import { afterEach, expect, it, vi } from 'vitest';
import { getMfhIndex, searchMfhEntries } from '../src/services/mfh/mfh-service.js';
import { handleMfhItemCommand, handleMfhSearchCommand } from '../src/commands/mfh.js';

afterEach(() => vi.unstubAllGlobals());

it('起動時に全件410でも6カテゴリを検索でき、詳細には切れたリンクを表示しない', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 410 }));
    vi.stubGlobal('fetch', fetch);
    const { entries } = await getMfhIndex();
    expect(new Set(entries.map(entry => entry.category))).toEqual(
        new Set(['armor', 'weapons', 'items', 'skills', 'talents', 'gems'])
    );
    const interaction = {
        deferReply: vi.fn(), editReply: vi.fn(),
        options: { getString: key => key === 'category' ? 'weapons' : '粗製の重いハンマー' }
    };
    await handleMfhSearchCommand(interaction);
    await handleMfhItemCommand(interaction);
    expect(interaction.editReply).toHaveBeenCalledTimes(2);
    for (const [reply] of interaction.editReply.mock.calls) {
        const embed = reply.embeds[0].toJSON();
        expect(embed.footer.text).toContain('保存データ');
        expect(JSON.stringify(embed)).toContain('粗製の重いハンマー');
        expect(JSON.stringify(embed)).not.toMatch(/undefined|gamedb\.wiki/);
    }
    expect(fetch).toHaveBeenCalledTimes(6);
});

it('MFHの部分障害では失敗・空のカテゴリだけ前回値を使い、復旧後は置き換える', async () => {
    let version = 1;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
        const category = new URL(url).pathname.split('/')[1];
        if (version === 2 && category === 'armor') {
            return new Response('', { status: 503 });
        }
        if (version === 2 && category === 'items') {
            return new Response('<html></html>');
        }
        if (version === 3) {
            throw new Error('offline');
        }
        return new Response(`<tr data-gamedb-catalogue-item data-id="${category}"
            data-name="Sample${version}"><td><a href="/${category}/">link</a></td></tr>`);
    }));

    const lookup = async (category) => (await searchMfhEntries('Sample', { category })).map(entry => entry.name);
    await getMfhIndex({ force: true });
    version = 2;
    await getMfhIndex({ force: true });
    expect(await lookup('weapons')).toEqual(['Sample2']);
    expect(await lookup('armor')).toEqual(['Sample1']);
    expect(await lookup('items')).toEqual(['Sample1']);

    version = 3;
    await expect(getMfhIndex({ force: true })).rejects.toThrow('MFH data could not be loaded');
    expect(await lookup('weapons')).toEqual(['Sample2']);
    version = 4;
    await getMfhIndex({ force: true });
    expect(await lookup('armor')).toEqual(['Sample4']);
    expect(await lookup('items')).toEqual(['Sample4']);
});
