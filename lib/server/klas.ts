import { klasUrl, KlasApiError } from '../klas/contract';
export async function fetchKlas(value: unknown, options: RequestInit = {}) {
    const url = klasUrl(value);
    const response = await fetch(url.href, { ...options, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        throw new KlasApiError('AUTH_ACTION_REQUIRED', response.status);
    }
    return response;
}
