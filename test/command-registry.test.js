import { expect, it, vi } from 'vitest';
import { commands, handleInteraction } from '../src/commands/registry.js';
import { replyInteractionError } from '../src/utils/discord-interaction.js';

it('全コマンドが重複なく登録される', () => {
    expect(commands.map(c => c.name).sort()).toEqual([
        'act-ff14', 'act-lol', 'act-ow', 'ark-backup', 'ark-edit', 'ark-join',
        'ark-reboot', 'ark-restore', 'ark-settings', 'ark-status', 'lol-stats',
        'lol-stats-champion', 'mfh-item', 'mfh-search', 'ow-stats', 'ow-stats-hero',
        'poe2-edit', 'poe2-market'
    ]);
});

it('未登録または失敗した補完には空の候補を返し、応答済みなら再送しない', async () => {
    const interaction = { isAutocomplete: () => true, respond: vi.fn(), reply: vi.fn() };
    await handleInteraction(interaction);
    expect(interaction.respond).toHaveBeenCalledExactlyOnceWith([]);
    interaction.respond.mockClear();
    await replyInteractionError(interaction);
    await replyInteractionError({ ...interaction, responded: true });
    expect(interaction.respond).toHaveBeenCalledExactlyOnceWith([]);
    expect(interaction.reply).not.toHaveBeenCalled();
});
