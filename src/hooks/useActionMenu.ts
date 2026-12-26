import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** AGF-S2-56, shared since AGF-S2-61: a small list of actions behind a "⋯" button. Escape or a click elsewhere closes it. */
export function useActionMenu(upClass: string) {
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const list = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        if (!open || !list.current || !button.current) return;
        const top = button.current.getBoundingClientRect().top, {height, bottom} = list.current.getBoundingClientRect();
        list.current.classList.toggle(upClass, bottom > window.innerHeight && top > height + 8); // no room below the button
    }, [open, upClass]);

    useEffect(() => {
        if (!open) return;
        const onElsewhere = (e: Event) => {
            if (!box.current?.contains(e.target as Node)) setOpen(false);
        };
        const onEscape = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            setOpen(false);
            button.current?.focus();
        };
        document.addEventListener("pointerdown", onElsewhere);
        document.addEventListener("focusin", onElsewhere);
        document.addEventListener("keydown", onEscape);
        return () => {
            document.removeEventListener("pointerdown", onElsewhere);
            document.removeEventListener("focusin", onElsewhere);
            document.removeEventListener("keydown", onEscape);
        };
    }, [open]);

    // A dialog gives the focus back to what had it, so that has to be a control that stays: the "⋯" button
    const choose = (action: () => void) => () => {
        button.current?.focus();
        setOpen(false);
        action();
    };
    return { open, setOpen, box, button, list, choose };
}
