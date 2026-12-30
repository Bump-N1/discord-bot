import { fetchWithTimeout } from '../../utils/http.js';

const RIOT_API_KEY = process.env.RIOT_API_KEY;

export const RIOT_PLATFORM = 'jp1';
export const RIOT_REGION = 'asia';

const errorMessages = {
    404: 'Data not found.',
    401: 'API key is not authorized.',
    403: 'API access denied or API key is invalid.',
    429: 'Rate limit exceeded.'
};

export const riotFetch = async (url) => {
    const response = await fetchWithTimeout(url, {
        headers: {
            'X-Riot-Token': RIOT_API_KEY
        }
    });

    if (!response.ok) {
        const detail = errorMessages[response.status];
        await response.body?.cancel().catch(() => {});
        throw new Error(detail
            ? `Riot API ${response.status}: ${detail}`
            : `Riot API error ${response.status}`);
    }

    try {
        return await response.json();
    } catch {
        throw new Error('Riot APIの応答を読み取れませんでした。');
    }
};
