import { lolCommand, handleLolCommand } from './lol.js';
import { lolChampionCommand, handleLolChampionCommand } from './lol-champion.js';
import { owCommand, handleOwCommand } from './ow.js';
import { owHeroCommand, handleOwHeroCommand, handleOwHeroAutocomplete } from './ow-hero.js';
import { ff14ActCommand, owActCommand, lolActCommand, handleActCommand, handleActComponent, handleActModalSubmit } from './act.js';
import { arkBackupCommand, arkEditCommand, arkJoinCommand, arkRebootCommand, arkRestoreCommand, arkSettingsCommand, arkStatusCommand, handleArkBackupCommand, handleArkEditCommand, handleArkJoinCommand, handleArkRebootCommand, handleArkRestoreCommand, handleArkSettingsCommand, handleArkStatusCommand } from './ark.js';
import { poe2EditCommand, poe2MarketCommand, handlePoe2EditCommand, handlePoe2MarketCommand } from './poe2.js';
import { mfhItemCommand, mfhSearchCommand, handleMfhItemCommand, handleMfhSearchCommand, handleMfhItemAutocomplete } from './mfh.js';

const routes = [
    { command: arkEditCommand, execute: handleArkEditCommand },
    { command: arkBackupCommand, execute: handleArkBackupCommand },
    { command: arkRestoreCommand, execute: handleArkRestoreCommand },
    { command: arkJoinCommand, execute: handleArkJoinCommand },
    { command: arkRebootCommand, execute: handleArkRebootCommand },
    { command: arkStatusCommand, execute: handleArkStatusCommand },
    { command: arkSettingsCommand, execute: handleArkSettingsCommand },
    { command: lolCommand, execute: handleLolCommand },
    { command: lolChampionCommand, execute: handleLolChampionCommand },
    { command: mfhSearchCommand, execute: handleMfhSearchCommand },
    { command: mfhItemCommand, execute: handleMfhItemCommand, autocomplete: handleMfhItemAutocomplete },
    { command: owCommand, execute: handleOwCommand },
    { command: owHeroCommand, execute: handleOwHeroCommand, autocomplete: handleOwHeroAutocomplete },
    { command: lolActCommand, execute: handleActCommand },
    { command: owActCommand, execute: handleActCommand },
    { command: ff14ActCommand, execute: handleActCommand },
    { command: poe2MarketCommand, execute: handlePoe2MarketCommand },
    { command: poe2EditCommand, execute: handlePoe2EditCommand }
];

export const commands = routes.map(({ command }) => command.toJSON());
const byName = new Map(routes.map(route => [route.command.name, route]));

export const handleInteraction = async interaction => {
    if (interaction.isAutocomplete()) {
        const complete = byName.get(interaction.commandName)?.autocomplete;
        return complete ? complete(interaction) : interaction.respond([]);
    }
    if (interaction.isStringSelectMenu() || interaction.isButton()) {
        return handleActComponent(interaction);
    }
    if (interaction.isModalSubmit()) {
        return handleActModalSubmit(interaction);
    }
    if (interaction.isChatInputCommand()) {
        return byName.get(interaction.commandName)?.execute(interaction);
    }
};
