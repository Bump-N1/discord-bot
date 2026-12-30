import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { backup, settings, status } = vi.hoisted(() => ({
    backup: vi.fn(),
    settings: vi.fn(),
    status: vi.fn()
}));

vi.mock('../src/services/ark/ark-backup-service.js', async original => ({
    ...await original(),
    createArkBackup: backup
}));
vi.mock('../src/services/ark/nitrado-client.js', async original => ({
    ...await original(),
    fetchNitradoServerStatus: status,
    fetchNitradoSettings: settings,
    fetchNitradoRestartSchedule: async () => ''
}));

const cwd = process.cwd();
const send = vi.fn();
const client = { channels: { fetch: async () => ({ isTextBased: () => true, send }) } };
const request = vi.fn();
const load = async name => JSON.parse(await readFile('data/ark-' + name + '.json', 'utf8'));
const active = () => Response.json({ data: { gameserver: { status: 'started' } } });
const ended = () => new Response('The service is currently in state 4', { status: 500 });
let dir;
let tickStatus;
let tickHistory;
let tickBackup;

beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'ark-monitor-'));
    process.chdir(dir);
    vi.resetModules();
    vi.resetAllMocks();
    vi.stubEnv('NITRADO_TOKEN', 'mock');
    vi.stubEnv('NITRADO_SERVICE_ID', 'mock');
    vi.stubEnv('ARK_NOTIFY_CHANNEL_ID', 'mock');
    vi.stubEnv('ARK_BACKUP_POLL_MS', '60000');
    vi.stubGlobal('fetch', request.mockImplementation(active));
    tickStatus = (await import('../src/services/ark/ark-monitor.js')).__testables.runMonitorTick;
    tickHistory = (await import('../src/services/ark/ark-config-history.js')).__testables.runHistoryTick;
    tickBackup = (await import('../src/services/ark/ark-backup-monitor.js')).__testables.runMonitorTick;
    status.mockResolvedValue({ state: 'online' });
    settings.mockResolvedValue({ settings: {
        experience: '1', taming: '1', harvesting: '1', hatching: '1',
        maturation: '1', weight: '1', autosave: '1'
    } });
    backup.mockImplementation(async ({ reason }) => ({
        id: 'saved', createdAt: new Date().toISOString(), reason, fileCount: 1
    }));
});

afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
});

const tickAll = () => Promise.all([tickStatus(client), tickHistory(), tickBackup(client)]);

it('終了時は全監視で照会を共有し、最終保存を一度だけ行い復旧後に再開する', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    request.mockImplementationOnce(ended);
    await tickAll();
    vi.advanceTimersByTime(59999);
    await tickAll();
    expect(request).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
    expect(settings).not.toHaveBeenCalled();
    expect(backup).toHaveBeenCalledExactlyOnceWith({ reason: 'サービス終了検知' });
    expect(await load('backup-monitor')).toMatchObject({ finalBackupAttempted: true, lastBackupId: 'saved' });

    vi.advanceTimersByTime(1);
    await tickAll();
    expect(request).toHaveBeenCalledTimes(2);
    expect(await load('monitor')).toMatchObject({ lastServerState: 'online' });
    expect((await load('config-history')).lastSnapshot.values.taming).toBe('1');
    expect(await load('backup-monitor')).toMatchObject({ finalBackupAttempted: false, serviceUnavailable: false });
    expect(backup).toHaveBeenCalledTimes(1);
    request.mockImplementationOnce(() => Response.json({ data: { status: 'expired' } }));
    await tickAll();
    expect(backup).toHaveBeenCalledTimes(2);
});

it('終了時にロック中なら最終保存を次回に持ち越し、成功後は繰り返さない', async () => {
    request.mockImplementation(ended);
    backup.mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'ARK_BACKUP_RUNNING' }));
    await tickBackup(client);
    expect((await load('backup-monitor')).finalBackupAttempted).toBeFalsy();
    expect(send).not.toHaveBeenCalled();
    await tickBackup(client);
    await tickBackup(client);
    expect(backup).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(await load('backup-monitor')).toMatchObject({ finalBackupAttempted: true, lastBackupId: 'saved' });
});

it('通常の500では監視を休止しない', async () => {
    request.mockImplementationOnce(() => new Response('temporary', { status: 500 }));
    await expect(tickHistory()).rejects.toMatchObject({ status: 500 });
    await tickHistory();
    expect(settings).toHaveBeenCalledTimes(1);
});

it('定期成功後の通知失敗で失敗通知や再バックアップを行わない', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    send.mockRejectedValue(new Error('send failed'));
    await tickBackup(client);
    await tickBackup(client);
    expect(backup).toHaveBeenCalledExactlyOnceWith({ reason: '定期バックアップ' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('ARK scheduled backup notification failed.');
    const state = await load('backup-monitor');
    expect(state.lastBackupId).toBe('saved');
    expect(state.backupErrorSignatures).toBeUndefined();
});
