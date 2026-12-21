export interface NativeApp {
    platform: 'android' | 'ios';
    version: number;
}

type NativeMinimumVersions = Partial<Record<NativeApp['platform'], number>>;

// TODO: 환경변수로 관리
const NATIVE_FEATURE_MIN_VERSIONS = {
    timetablePreview: { android: 38, ios: 10 },
    schedule: { android: 38, ios: 10 },
    notice: { android: 38, ios: 10 },
    klasApi: { android: 34, ios: 2 },
    floatingBack: { ios: 9 },
    systemTabBar: { ios: 3 },
};

export const getNativeAppFromUserAgent = (userAgent = typeof window === "undefined" ? "" : navigator.userAgent): NativeApp | null => {
    const android = userAgent.match(/AndroidApp_v(\d+)/);
    if (android) {
        return { platform: "android", version: parseInt(android[1], 10) };
    }
    const ios = userAgent.match(/iOSApp_v(\d+)/);
    if (ios) {
        return { platform: "ios", version: parseInt(ios[1], 10) };
    }
    return null;
};

export const checkNativeAppCompatibility = (app: NativeApp | null | undefined, minVersions?: NativeMinimumVersions) => {
    if (!app) return false;
    const minVersion = minVersions?.[app.platform];
    if (minVersion == null) return false;
    return app.version >= minVersion;
};

export const isNativeFeatureCompatible = (feature: keyof typeof NATIVE_FEATURE_MIN_VERSIONS, app = getNativeAppFromUserAgent()) => {
    const apiApp = feature === 'klasApi' && !app && typeof window !== 'undefined' ? window.__klasNativeApiApp : app;
    return checkNativeAppCompatibility(apiApp, NATIVE_FEATURE_MIN_VERSIONS[feature]);
};

export const hasKlasSession = (token: string | null | undefined) => isNativeFeatureCompatible('klasApi') || Boolean(token);
if (isNativeFeatureCompatible('klasApi')) {
    window.__klasNativeApi = true;
    try { window.localStorage.removeItem('klasSessionToken'); } catch {}
}
