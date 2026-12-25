import {Eye, EyeOff, Lock} from "lucide-react";
import {MENU_STATUS_CLASSES, menuStatus} from "../../utils/menuStatus";

const ICONS = {Live: Eye, Private: Lock, Unpublished: EyeOff};

// Live / Private / Unpublished badge for a menu (AGF-S1-15); with an icon on the Menus page (AGF-S2-56)
export default function MenuStatusBadge({menu, icon}: { menu: { active?: boolean; visibility?: string }; icon?: boolean }) {
    const status = menuStatus(menu);
    const Icon = ICONS[status];
    return (
        <span
            data-testid="menu-status"
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${MENU_STATUS_CLASSES[status]}`}
        >
            {icon && <Icon aria-hidden="true"/>}
            {status}
        </span>
    );
}
