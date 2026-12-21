import { useEffect, useRef } from 'react';
import KlasNativeBridge from './klasNativeBridge';

function notifyNativeBottomSheet(method: 'openWebViewBottomSheet' | 'closeWebViewBottomSheet') {
    try {
        if (KlasNativeBridge.isAvailable(method)) {
            Promise.resolve(KlasNativeBridge[method]()).catch(() => {});
        }
    } catch {
        // The web sheet can still close even if the native bridge is unavailable.
    }
}

export function useNativeBottomSheet(open: boolean, onClose: () => void) {
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return;
        const previous = window.closeWebViewBottomSheet;
        const close = () => onCloseRef.current();
        window.closeWebViewBottomSheet = close;
        notifyNativeBottomSheet('openWebViewBottomSheet');

        return () => {
            if (window.closeWebViewBottomSheet !== close) return;
            if (previous) window.closeWebViewBottomSheet = previous;
            else delete window.closeWebViewBottomSheet;
            notifyNativeBottomSheet('closeWebViewBottomSheet');
        };
    }, [open]);
}
