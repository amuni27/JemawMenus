import {useEffect, useRef, useState} from "react";
import {Link, useNavigate, useParams} from "react-router-dom";
import {Menu, MenuDuplicateResult} from "../../types/menu";
import menuApi from "../../api/menuApi";
import {useAuth} from "../../app/context/AuthContext";
import DeleteDialog from "../../components/menu/DeleteDialog";
import {useMenus} from "../../hooks/useMenus";
import LoadError from "../../components/ui/LoadError";
import MenuStatusBadge from "../../components/menu/MenuStatusBadge";
import {errorMessage} from "../../utils/errorMessage";
import DuplicateMenuDialog from "../../components/menu/DuplicateMenuDialog";
import MenuActions from "../../components/menu/MenuActions";
import {useToast} from "../../components/ui/ToastContext";
import {menuStatus} from "../../utils/menuStatus";
import {BookOpen, EyeOff, Plus} from "lucide-react";
import "./menusPage.css";

// The API sends UTC times with or without a fraction; without the "Z" their text sorts by time
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z?$/;
/** Newest first; equal times by id, so the order never changes by itself. A missing time: the order that arrived. */
function newestFirst(menus: Menu[]): Menu[] {
    if (!menus.every((m) => TIME.test(m.createdAt ?? ""))) return menus;
    const time = (m: Menu) => m.createdAt.replace("Z", "");
    return [...menus].sort((a, b) => (time(a) < time(b) ? 1 : time(a) > time(b) ? -1 : a.id < b.id ? -1 : 1));
}
const isLive = (menu: Menu) => menuStatus(menu) === "Live";
const amharic = (text: string) => (/[\u1200-\u137f]/.test(text) ? "am" : undefined);
const short = (name: string) => (Array.from(name).length > 60 ? Array.from(name).slice(0, 60).join("") + "…" : name);

export default function MenusListPage() {
    const auth = useAuth();
    const {tenantSlug} = useParams();
    const {deleteMenu} = useMenus();

    const [menus, setMenus] = useState<Menu[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");

    const [deleting, setDeleting] = useState<Menu>();
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [deleteError, setDeleteError] = useState("");
    const [announcement, setAnnouncement] = useState(""); // for screen readers: toasts aren't announced
    const title = useRef<HTMLHeadingElement>(null);
    const latest = useRef(0); // only the answer to the last request counts

    // AGF-S2-18: duplicate a menu
    const navigate = useNavigate();
    const toast = useToast();
    const [duplicating, setDuplicating] = useState<Menu | null>(null);

    const duplicated = ({menu, itemsCopied, imagesNotCopied}: MenuDuplicateResult) => {
        const images = imagesNotCopied > 0
            ? `. ${imagesNotCopied} image${imagesNotCopied === 1 ? "" : "s"} couldn't be copied.`
            : "";
        toast(`Menu duplicated: ${itemsCopied} item${itemsCopied === 1 ? "" : "s"} copied${images}`);
        setDuplicating(null);
        navigate(`/${auth.business?.id ?? menu.businessId}/admin/menus/${menu.id}`);
    };

    const openDelete = (menu: Menu) => {
        setDeleteError("");
        setAnnouncement("");
        setDeleting(menu);
    };

    // Failures show an error with Retry instead of loading forever (AGF-S1-11);
    // an expired session is handled by the route guard
    const load = async () => {
        const request = ++latest.current;
        setLoading(true);
        setLoadError("");
        try {
            const response = await menuApi.listMenus();
            if (request === latest.current) setMenus(response.data);
        } catch (err) {
            if (request === latest.current) setLoadError(errorMessage(err, "Failed to load menus"));
        } finally {
            if (request === latest.current) setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, [tenantSlug]);

    // After a deletion the row is gone, and "More" with it: the focus goes to the page's title
    useEffect(() => {
        if (announcement) title.current?.focus();
    }, [announcement]);

    const confirmDelete = async () => {
        if (!deleting) return;
        const {id, name} = deleting;
        try {
            setDeleteLoading(true);
            setDeleteError("");
            await deleteMenu(id);
        } catch (err: any) {
            setDeleteError(err?.response?.data?.message || err?.message || "Failed to delete menu");
            return;
        } finally {
            setDeleteLoading(false);
        }
        setDeleting(undefined);
        setMenus((all) => all.filter((m) => m.id !== id));
        setAnnouncement(`Menu deleted: ${name}`);
        toast(`Menu deleted: ${short(name)}`);
        // Read the list again while it stays in view; without an answer it is still right
        const request = ++latest.current;
        menuApi.listMenus().then((r) => { if (request === latest.current) setMenus(r.data); }, () => {});
    };

    const sorted = newestFirst(menus);
    const live = sorted.filter(isLive), hidden = sorted.filter((m) => !isLive(m));
    const groups: [string, Menu[]][] = menus.length > 3 && live.length > 0 && hidden.length > 0
        ? [["Guests can see", live], ["Hidden from guests", hidden]] : [["", [...live, ...hidden]]];
    const loaded = !loading && !loadError;
    const empty = loaded && menus.length === 0;

    const editor = (m: Menu) => `/${auth.business?.id}/admin/menus/${m.id}`;
    const type = (m: Menu) => m.menuTypeName ?? m.menuType?.name;
    const nameOf = (m: Menu) => (
        <>
            <Link to={editor(m)} className="mp-name" data-menu-name lang={amharic(m.name)}>{m.name}</Link>
            {m.description && <p className="mp-note" lang={amharic(m.description)}>{m.description}</p>}
        </>
    );
    const actions = (m: Menu) => (
        <div className="mp-actions">
            <Link to={editor(m)} className="mp-btn" aria-label={`Edit dishes of ${m.name}`}>Edit dishes</Link>
            <MenuActions name={m.name} editPath={`/${tenantSlug}/admin/menus/${m.id}/edit`} onDuplicate={() => setDuplicating(m)} onDelete={() => openDelete(m)}/>
        </div>
    );
    const create = (text: string) => (
        <Link to={`/${tenantSlug}/admin/menus/new`} className="mp-btn mp-new"><Plus aria-hidden="true"/>{text}</Link>
    );

    return (
        <div className="mp-page">
            <div className="mp-head">
                <h2 ref={title} tabIndex={-1}>Menus</h2>
                <p>
                    {loaded && !empty
                        ? `${menus.length} menu${menus.length === 1 ? "" : "s"}, ${live.length} live. Guests open live menus with your QR code.`
                        : "Create and manage the menus guests open with your QR code."}
                </p>
                {!empty && create("Create Menu")}
            </div>
            {!loading && <p role="status" className="mp-sr">{announcement}</p>}

            {loading ? (
                <div className="mp-box" role="status">
                    <span className="mp-sr">Loading menus</span>
                    {[1, 2, 3, 4].map((i) => <div key={i} className="mp-wait" aria-hidden="true"><i/><i/><i/><i/></div>)}
                </div>
            ) : loadError ? (
                <LoadError message={loadError} onRetry={load}/>
            ) : empty ? (
                <div className="mp-box mp-empty">
                    <span><BookOpen aria-hidden="true"/></span>
                    <h3>No menus yet</h3>
                    <p>Create a menu and add your dishes. When you publish it, guests can open it with your QR code.</p>
                    {create("Create your first menu")}
                </div>
            ) : (
                <>
                    {live.length === 0 && (
                        <p className="mp-hint">
                            <EyeOff aria-hidden="true"/>
                            <span>
                                None of your menus is live, so guests don't see a menu yet.
                                {hidden.some((m) => menuStatus(m) === "Unpublished") && " Choose “Edit dishes” to open a menu and publish it."}
                            </span>
                        </p>
                    )}

                    {/* The styles show one of the two: the table from 1024 px on, cards below */}
                    <div className="mp-box mp-wide">
                        <table>
                            <caption className="mp-sr">Your menus</caption>
                            <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
                            {groups.map(([heading, list]) => (
                                <tbody key={heading}>
                                    {heading && <tr className="mp-group"><th colSpan={4} scope="rowgroup">{`${heading} (${list.length})`}</th></tr>}
                                    {list.map((m) => (
                                        <tr key={m.id} data-menu-row>
                                            <th scope="row">{nameOf(m)}</th>
                                            <td>{type(m)}</td>
                                            <td><MenuStatusBadge menu={m} icon/></td>
                                            <td>{actions(m)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            ))}
                        </table>
                    </div>
                    <div className="mp-narrow">
                        {groups.map(([heading, list]) => (
                            <section key={heading}>
                                {heading && <h3>{`${heading} (${list.length})`}</h3>}
                                <ul className="mp-cards">
                                    {list.map((m) => (
                                        <li key={m.id} data-menu-row className="mp-box mp-card">
                                            <div>{nameOf(m)}</div>
                                            <div className="mp-facts"><MenuStatusBadge menu={m} icon/>{type(m) && <span>Type: {type(m)}</span>}</div>
                                            {actions(m)}
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                </>
            )}

            {duplicating && (
                <DuplicateMenuDialog key={duplicating.id} menu={duplicating} onClose={() => setDuplicating(null)} onDuplicated={duplicated}/>
            )}
            {deleting && (
                <DeleteDialog kind="menu" name={deleting.name} live={isLive(deleting)} busy={deleteLoading} error={deleteError}
                              onClose={() => setDeleting(undefined)} onConfirm={confirmDelete}/>
            )}
        </div>
    );
}
