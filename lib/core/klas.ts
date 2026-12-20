import { isNativeFeatureCompatible } from './nativeApp';
import { klasPath, KlasApiError } from '../klas/contract';
import { nativeKlasRequest } from '../klas/nativeTransport';
export async function KLAS<T = unknown>(url: string, _token: string | null, body?: unknown, options: { signal?: AbortSignal } = {}): Promise<T> {
    const path = klasPath(url);
    if (!isNativeFeatureCompatible('klasApi')) throw new KlasApiError('NATIVE_API_REQUIRED');
    return nativeKlasRequest<T>(path, body, { signal: options.signal });
}

export async function KLAS_PAGE(url: string, options: { signal?: AbortSignal } = {}): Promise<string> {
    const path = klasPath(url);
    if (!isNativeFeatureCompatible('klasApi')) throw new KlasApiError('NATIVE_API_REQUIRED');
    return nativeKlasRequest<string>(`page:${path}`, null, { signal: options.signal });
}
