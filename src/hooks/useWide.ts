import { useSyncExternalStore } from "react";

const query = () => (typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 640px)") : undefined);
const subscribe = (onChange: () => void) => {
    const media = query();
    media?.addEventListener("change", onChange);
    return () => media?.removeEventListener("change", onChange);
};

/** True from Tailwind's `sm` width, for content that belongs in another place on phones (not only another style). */
export const useWide = () => useSyncExternalStore(subscribe, () => query()?.matches ?? false);
