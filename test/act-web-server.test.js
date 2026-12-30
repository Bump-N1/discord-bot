import { Readable } from 'node:stream';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { startActWebServer } from '../src/services/act/act-web-server.js';
import { buildActCreateUrl, buildArkBackupUrl, buildArkEditUrl } from '../src/services/act/act-web-auth.js';
import { applyArkEdit } from '../src/services/ark/ark-edit-service.js';
import { restoreArkBackup } from '../src/services/ark/ark-backup-service.js';
import { postActDiscordMessage } from '../src/services/act/act-discord.js';

vi.mock('node:http', async importOriginal => ({
    ...await importOriginal(), createServer: vi.fn(() => ({ listen: vi.fn() }))
}));
vi.mock('../src/services/ark/ark-config.js', () => ({ getArkConfig: () => ({}) }));
vi.mock('../src/services/ark/ark-edit-service.js', () => ({ applyArkEdit: vi.fn() }));
vi.mock('../src/services/ark/ark-backup-service.js', () => ({ restoreArkBackup: vi.fn() }));
vi.mock('../src/services/act/act-store.js', () => ({ saveAct: vi.fn() }));
vi.mock('../src/services/act/act-discord.js', () => ({ postActDiscordMessage: vi.fn() }));

beforeEach(() => {
    vi.stubEnv('ACT_WEB_BASE_URL', 'https://example.test');
    vi.stubEnv('ACT_WEB_SIGNING_SECRET', 'test-only');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    startActWebServer({ channels: { fetch: async () => { throw new Error('offline'); } } });
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
});

const post = async (url, chunks) => {
    const request = Object.assign(Readable.from(chunks), { method: 'POST', url });
    const response = {
        setHeader: vi.fn(), writeHead: status => { response.status = status; },
        end: data => { response.body = JSON.parse(data); }
    };
    await createServer.mock.lastCall[0](request, response);
    return { status: response.status, body: response.body };
};

it.each([
    ['/api/act/create', buildActCreateUrl, postActDiscordMessage, 201],
    ['/api/ark-edit/save', buildArkEditUrl, applyArkEdit, 200],
    ['/api/ark-backup/restore', buildArkBackupUrl, restoreArkBackup, 200]
])('%s は失敗後に再試行可能で同時実行と成功後の再送を拒否する', async (url, build, operation, success) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-11T00:00:00Z'));
    const token = new URL(build({ commandName: 'act-lol', mode: 'ARAM' })).searchParams.get('token');
    const bytes = Buffer.from(JSON.stringify({ token, datetime: '12/20 19:00', details: '募集' }));
    const split = bytes.indexOf('募') + 1;
    const submit = async () => (await post(url, [bytes.subarray(0, split), bytes.subarray(split)])).status;
    operation.mockRejectedValueOnce(new Error('failed'));
    expect(await submit()).toBe(400);
    operation.mockClear();
    const pending = Promise.withResolvers();
    operation.mockReturnValueOnce(pending.promise);
    const first = submit();
    await vi.waitFor(() => expect(operation).toHaveBeenCalledTimes(1));
    const duplicate = await submit();
    pending.resolve({ id: 'party', changed: true });
    expect(await first).toBe(success);
    expect(duplicate).toBe(400);
    expect(await submit()).toBe(400);
    expect(operation).toHaveBeenCalledTimes(1);
    if (success === 201) expect(operation.mock.calls[0][1].details).toBe('募集');
});

it.each(['/api/act/create', '/api/ark-edit/save', '/api/ark-backup/restore', '/api/poe2-market/settings'])(
    '%s は不正JSONや型違いを共通の入力エラーとして返す', async url => {
        for (const input of ['{', 'null', '[]', '{"token":[]}']) {
            expect(await post(url, [Buffer.from(input)])).toEqual({
                status: 400, body: { error: '送信内容が正しくありません。' }
            });
        }
    }
);
