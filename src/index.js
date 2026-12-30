import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';
import { handleInteraction } from './commands/registry.js';
import { startArkStatusMonitor } from './services/ark/ark-monitor.js';
import { startArkConfigHistoryMonitor } from './services/ark/ark-config-history.js';
import { startArkBackupMonitor } from './services/ark/ark-backup-monitor.js';
import { startActMonitor } from './services/act/act-monitor.js';
import { startActWebServer } from './services/act/act-web-server.js';
import { startPoe2MarketMonitor } from './services/poe2/poe2-market-monitor.js';
import { warmMfhIndex } from './services/mfh/mfh-service.js';
import { replyInteractionError } from './utils/discord-interaction.js';

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds
    ]
});

client.once('clientReady', () => {
    console.log('Discord client ready.');
    startArkStatusMonitor(client);
    startArkConfigHistoryMonitor();
    startArkBackupMonitor(client);
    startActMonitor(client);
    startActWebServer(client);
    startPoe2MarketMonitor(client);
    void warmMfhIndex().catch(error => {
        console.warn('MFH index warm-up failed:', error.message);
    });
});

client.on('interactionCreate', interaction => {
    void handleInteraction(interaction).catch(async error => {
        console.error('Discord interaction failed:', error?.code ?? error?.name);

        try {
            await replyInteractionError(interaction);
        } catch (replyError) {
            console.error('Discord interaction error reply failed:', replyError?.code ?? replyError?.name);
        }
    });
});

client.login(process.env.DISCORD_TOKEN).catch(error => {
    console.error('Discord login failed:', error?.code ?? error?.name);
    process.exitCode = 1;
});
