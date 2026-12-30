import { getArkConfig } from './ark-config.js';
import { fetchNitradoGameServer, isTerminalNitradoServiceError } from './nitrado-client.js';

const TERMINAL_SERVICE_STATUSES = new Set([
    'cancelled',
    'canceled',
    'deleted',
    'expired',
    'inactive',
    'suspended',
    'terminated'
]);

const checkService = async (config) => {
    try {
        const gameServer = await fetchNitradoGameServer(config);
        const status = String(gameServer?.status || '').toLowerCase();
        const terminal = TERMINAL_SERVICE_STATUSES.has(status);

        return {
            gameServer: terminal ? undefined : gameServer,
            available: !terminal,
            terminal: terminal,
            status: status || 'unknown',
            reason: terminal ? `service status is ${status}` : ''
        };
    } catch (error) {
        if (isTerminalNitradoServiceError(error)) {
            return {
                available: false,
                terminal: true,
                status: String(error.status || 'unavailable'),
                reason: error.message
            };
        }

        throw error;
    }
};

let monitor;

export const checkArkMonitorAvailability = async () => {
    const config = getArkConfig();
    if (monitor?.serviceId !== config.nitradoServiceId) {
        monitor = { serviceId: config.nitradoServiceId };
    }

    const state = monitor;
    if (state.terminal && Date.now() < state.retryAt) {
        return state.terminal;
    }

    if (!state.pending) {
        state.pending = checkService(config).then(result => {
            state.terminal = result.terminal ? result : null;
            return result;
        }).finally(() => {
            if (state.terminal) {
                state.retryAt = Date.now() + config.backupPollMs;
            }
            state.pending = null;
        });
    }
    return state.pending;
};

export const getArkServiceAvailability = async () => {
    const { available, terminal, status, reason } = await checkArkMonitorAvailability();
    return { available, terminal, status, reason };
};
