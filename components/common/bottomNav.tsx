import { isNativeFeatureCompatible } from '../../lib/core/nativeApp';
import { useSyncExternalStore } from "react";
import GradualBlur from "../common/GradualBlur";

const emptySubscribe = () => () => { };

const getSystemTabBarCompat = () => isNativeFeatureCompatible("systemTabBar");

const getServerCompat = () => false;

function BottomNav() {
    const hasSystemTabBar = useSyncExternalStore(emptySubscribe, getSystemTabBarCompat, getServerCompat);
    return (
        <>
            <nav className="app-bottom-nav">
                {!hasSystemTabBar && <GradualBlur
                    position="bottom"
                    height="8rem"
                    strength={1.5}
                />}
            </nav>
        </>
    );
}

export default BottomNav;
