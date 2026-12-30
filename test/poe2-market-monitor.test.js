import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/poe2/poe2-market-client.js', () => ({
    fetchPoe2MarketSnapshot: vi.fn()
}));
vi.mock('../src/formatters/poe2-market-image.js', () => ({
    buildPoe2MarketImage: vi.fn()
}));

let originalCwd;
let tempDir;
let store;
let monitor;

beforeEach(async () => {
    originalCwd = process.cwd();
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'poe2-market-monitor-'));
    process.chdir(tempDir);
    vi.resetModules();
    store = await import('../src/services/poe2/poe2-market-store.js');
    monitor = await import('../src/services/poe2/poe2-market-monitor.js');
}, 30000);

afterEach(async function() {
    process.chdir(originalCwd);
    await rm(tempDir, {
        recursive: true,
        force: true
    });
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetAllMocks();
});

describe('PoE2 market monitor tick', () => {
    const subscribe = async (id, product) => {
        await store.savePoe2MarketSettings(id, [{ id: product, label: product }], 'user');
        await store.savePoe2MarketSubscription({ guildId: id, channelId: id, lastPostedChangeId: 'old' });
    };

    const setup = async () => {
        const { fetchPoe2MarketSnapshot } = await import('../src/services/poe2/poe2-market-client.js');
        const { buildPoe2MarketImage } = await import('../src/formatters/poe2-market-image.js');
        fetchPoe2MarketSnapshot.mockResolvedValue({ changeId: 'new' });
        buildPoe2MarketImage.mockResolvedValue(Buffer.from('image'));
        const send = vi.fn();
        const channel = { isTextBased: () => true, send };
        const client = { channels: { fetch: vi.fn().mockResolvedValue(channel) } };
        return { client, channel, send, fetchPoe2MarketSnapshot, buildPoe2MarketImage };
    };

    it.each(['fetch', 'render'])('%s 失敗時も別グループに投稿し、次回は失敗分だけ再送する', async stage => {
        const { client, send, fetchPoe2MarketSnapshot, buildPoe2MarketImage } = await setup();
        await subscribe('a', 'exalted');
        await subscribe('b', 'divine');
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const failing = stage === 'fetch' ? fetchPoe2MarketSnapshot : buildPoe2MarketImage;
        failing.mockRejectedValueOnce(new Error('private-test-value'));

        await monitor.__testables.runPoe2MarketMonitorTick(client);
        expect(client.channels.fetch).toHaveBeenCalledExactlyOnceWith('b');
        expect((await store.getPoe2MarketSubscription('a')).lastPostedChangeId).toBe('old');
        expect((await store.getPoe2MarketSubscription('b')).lastPostedChangeId).toBe('new');
        expect(log).toHaveBeenCalledOnce();
        expect(log.mock.calls.flat().join(' ')).not.toContain('private-test-value');

        await monitor.__testables.runPoe2MarketMonitorTick(client);
        expect(client.channels.fetch).toHaveBeenLastCalledWith('a');
        expect(send).toHaveBeenCalledTimes(2);
        expect((await store.getPoe2MarketSubscription('a')).lastPostedChangeId).toBe('new');
    });

    it('送信中に停止・再登録された購読を古い送信結果で上書きしない', async () => {
        const { client, send } = await setup();
        await subscribe('a', 'divine');
        const replacement = {
            channelId: 'a', guildId: 'a', enabledAt: new Date().toISOString(), lastPostedChangeId: 'replacement'
        };
        send.mockImplementationOnce(async () => {
            await store.removePoe2MarketSubscription('a');
            await store.savePoe2MarketSubscription(replacement);
        });

        await monitor.__testables.runPoe2MarketMonitorTick(client);
        expect(send).toHaveBeenCalledOnce();
        expect(await store.getPoe2MarketSubscription('a')).toEqual(replacement);
    });

    it('送信直前のコマンド停止と設定編集を反映し、同じグループの別チャンネルは投稿する', async () => {
        const { client, channel, send } = await setup();
        const { handlePoe2MarketCommand } = await import('../src/commands/poe2.js');
        for (const id of ['a', 'b', 'c']) {
            await subscribe(id, 'divine');
        }
        const editReply = vi.fn();
        client.channels.fetch.mockImplementationOnce(async () => {
            await handlePoe2MarketCommand({ channelId: 'a', guildId: 'a', deferReply: vi.fn(), editReply });
            await store.savePoe2MarketSettings('b', [], 'user');
            return channel;
        });
        await monitor.__testables.runPoe2MarketMonitorTick(client);
        expect(editReply).toHaveBeenCalledWith({ content: expect.stringContaining('停止') });
        expect(send).toHaveBeenCalledOnce();
        expect(await store.getPoe2MarketSubscription('a')).toBeNull();
        expect((await store.getPoe2MarketSubscription('b')).lastPostedChangeId).toBe('old');
        expect((await store.getPoe2MarketSubscription('c')).lastPostedChangeId).toBe('new');
    });
});

describe('PoE2 market monitor helpers', function() {
    it('同じギルド設定の購読をまとめ、投稿頻度と選択アイテムが違えば分ける', async function() {
        await store.savePoe2MarketSettings('guild-a', [
            {
                id: 'exalted',
                label: '高貴なオーブ'
            }
        ], 'user', {
            postIntervalHours: 2
        });
        await store.savePoe2MarketSettings('guild-b', [
            {
                id: 'divine',
                label: '神のオーブ'
            }
        ], 'user', {
            postIntervalHours: 1
        });

        const groups = await monitor.__testables.buildSubscriptionGroups([
            {
                channelId: 'channel-a1',
                guildId: 'guild-a'
            },
            {
                channelId: 'channel-a2',
                guildId: 'guild-a'
            },
            {
                channelId: 'channel-b1',
                guildId: 'guild-b'
            }
        ]);

        expect(groups.size).toBe(2);
        expect(Array.from(groups.values()).map(function(group) {
            return {
                interval: group.settings.postIntervalHours,
                channels: group.subscriptions.map(function(subscription) {
                    return subscription.channelId;
                })
            };
        })).toEqual([
            {
                interval: 2,
                channels: ['channel-a1', 'channel-a2']
            },
            {
                interval: 1,
                channels: ['channel-b1']
            }
        ]);
    });

    it('相場画像だけを投稿し、価格変動の本文を付けない', async function() {
        const send = vi.fn();
        const client = {
            channels: {
                fetch: vi.fn().mockResolvedValue({
                    isTextBased: vi.fn().mockReturnValue(true),
                    send: send
                })
            }
        };

        await monitor.__testables.sendSnapshotImage(client, 'channel-id', Buffer.from('image'));

        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][0].content).toBeUndefined();
        expect(send.mock.calls[0][0].files).toHaveLength(1);
    });
    it('投稿頻度に応じて投稿要否を判定する', function() {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-07-09T12:00:00.000Z'));

        expect(monitor.__testables.isPostDue({
            lastPostedAt: '2026-07-09T10:30:00.000Z'
        }, 2)).toBe(false);
        expect(monitor.__testables.isPostDue({
            lastPostedAt: '2026-07-09T09:59:59.000Z'
        }, 2)).toBe(true);
        expect(monitor.__testables.isPostDue({
            enabledAt: ''
        }, 1)).toBe(true);
    });
});
