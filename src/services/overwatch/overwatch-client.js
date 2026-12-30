import { fetchWithTimeout } from '../../utils/http.js';

const OVERFAST_BASE_URL = 'https://overfast-api.tekrop.fr';

const errorMessages = {
    404: 'player not found or profile is private.',
    429: 'rate limit exceeded.'
};

export const overfastFetch = async (path) => {
    const url = `${OVERFAST_BASE_URL}${path}`;
    const response = await fetchWithTimeout(url, {
        headers: {
            Accept: 'application/json'
        }
    });

    if (!response.ok) {
        const detail = errorMessages[response.status];
        await response.body?.cancel().catch(() => {});
        throw new Error(detail
            ? `OverFast API ${response.status}: ${detail}`
            : `OverFast API error ${response.status}`);
    }

    try {
        return await response.json();
    } catch {
        throw new Error('OverFast APIの応答を読み取れませんでした。');
    }
};

export function buildOverfastPlayerId(battleTag) {
    const value = String(battleTag || '').trim();

    if (!value.includes('#')) {
        throw new Error('BattleTagは `名前#タグ` の形式で指定してください。');
    }

    return value.replace('#', '-');
}
