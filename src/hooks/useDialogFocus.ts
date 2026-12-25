import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

const CONTROLS = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)";

/**
 * AGF-S2-56: keyboard behavior of an open dialog. Render the component that calls this only while the dialog is open.
 * The page behind can't be used, Tab and Shift+Tab stay inside, and the focus returns to where it was, if that still exists.
 * While `busy` the controls are disabled, so the dialog itself holds the focus. The first focus is the caller's (autoFocus).
 */
export function useDialogFocus(dialog: RefObject<HTMLElement | null>, busy: boolean) {
    const [opener] = useState(() => document.activeElement); // before autoFocus moves it
    const first = useRef<HTMLElement | null>(null);
    const beforeBusy = useRef<Element | null>(null);

    useLayoutEffect(() => {
        const box = dialog.current;
        if (box?.contains(document.activeElement)) first.current = document.activeElement as HTMLElement;
        else (first.current ?? box)?.focus(); // React's strict mode runs this twice in development
        const behind = Array.from(document.body.children).filter((e) => !e.contains(box) && !e.hasAttribute("inert"));
        behind.forEach((e) => e.setAttribute("inert", ""));
        return () => {
            behind.forEach((e) => e.removeAttribute("inert"));
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        };
    }, [dialog, opener]);

    useLayoutEffect(() => {
        if (busy) {
            beforeBusy.current = document.activeElement;
            dialog.current?.focus();
        } else if (beforeBusy.current instanceof HTMLElement) {
            beforeBusy.current.focus();
            beforeBusy.current = null;
        }
    }, [busy, dialog]);

    useEffect(() => {
        const onTab = (e: KeyboardEvent) => {
            const box = dialog.current;
            if (e.key !== "Tab" || !box) return;
            const controls = Array.from(box.querySelectorAll<HTMLElement>(CONTROLS));
            const at = controls.indexOf(document.activeElement as HTMLElement), last = controls.length - 1;
            if (e.shiftKey ? at > 0 : at >= 0 && at < last) return; // the browser moves it, still inside
            e.preventDefault();
            (controls[e.shiftKey ? last : 0] ?? box).focus();
        };
        document.addEventListener("keydown", onTab);
        return () => document.removeEventListener("keydown", onTab);
    }, [dialog]);
}
