import {useId} from "react";
import {Link} from "react-router-dom";
import {Copy, Ellipsis, SquarePen, Trash2} from "lucide-react";
import {useActionMenu} from "../../hooks/useActionMenu";

type Props = { name: string; editPath: string; onDuplicate: () => void; onDelete: () => void };

/** AGF-S2-56: "More" for one menu on the Menus page (styles: menusPage.css). Escape or a click elsewhere closes it. */
export default function MenuActions({name, editPath, onDuplicate, onDelete}: Props) {
    const id = useId();
    const {open, setOpen, box, button, list, choose} = useActionMenu("mp-up");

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
