import {useEffect, useId, useLayoutEffect, useRef, useState} from "react";
import {Link} from "react-router-dom";
import {Copy, Ellipsis, SquarePen, Trash2} from "lucide-react";

type Props = { name: string; editPath: string; onDuplicate: () => void; onDelete: () => void };

/** AGF-S2-56: "More" for one menu on the Menus page (styles: menusPage.css). Escape or a click elsewhere closes it. */
export default function MenuActions({name, editPath, onDuplicate, onDelete}: Props) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const box = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const list = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        if (!open || !list.current || !button.current) return;
        const top = button.current.getBoundingClientRect().top, {height, bottom} = list.current.getBoundingClientRect();
        list.current.classList.toggle("mp-up", bottom > window.innerHeight && top > height + 8); // no room below the button
    }, [open]);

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

    // The dialog gives the focus back to what had it, so that has to be a control that stays: the "More" button
    const choose = (action: () => void) => () => {
        button.current?.focus();
        setOpen(false);
        action();
    };

    return (
        <div className="mp-more" ref={box}>
            <button type="button" ref={button} className="mp-btn mp-icon" aria-label={`More actions for ${name}`} aria-expanded={open}
                    aria-controls={open ? id : undefined} onClick={() => setOpen((v) => !v)}><Ellipsis aria-hidden="true"/></button>
            {open && (
                <div id={id} ref={list} className="mp-pop">
                    <Link to={editPath} className="mp-act" aria-label={`Edit details of ${name}`}><SquarePen aria-hidden="true"/>Edit details</Link>
                    <button type="button" className="mp-act" aria-label={`Duplicate ${name}`} onClick={choose(onDuplicate)}><Copy aria-hidden="true"/>Duplicate</button>
                    <button type="button" className="mp-act mp-red" aria-label={`Delete ${name}`} onClick={choose(onDelete)}><Trash2 aria-hidden="true"/>Delete</button>
                </div>
            )}
        </div>
    );
}
