import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import menuApi from "../../api/menuApi";
import MenuWizard from "./MenuWizard";
import MenuFormFrame from "./MenuFormFrame";
import { Menu, MenuDto } from "../../types/menu";
import LoadError from "../../components/ui/LoadError";
import { errorMessage, isNotFound } from "../../utils/errorMessage";
import NotFound from "../../components/NotFound";

export default function MenuEditPage() {
  const { tenantSlug, menuId } = useParams<{ tenantSlug: string; menuId: string }>();
  const navigate = useNavigate();

  const [menu, setMenu] = useState<Menu | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [notFound, setNotFound] = useState(false); // AGF-S2-33

  useEffect(() => {
    if (!menuId) return;
    menuApi
      .getMenu(menuId)
      .then((res: any) => setMenu(res.data))
      .catch((err: any) => {
        setNotFound(isNotFound(err));
        setError(errorMessage(err, "Failed to load menu"));
      })
      .finally(() => setLoading(false));
  }, [menuId, attempt]);

  const handleSave = async (data: MenuDto) => {
    if (!menuId || !tenantSlug) return;
    await menuApi.updateMenu(menuId, data);
    navigate(`/${tenantSlug}/admin/menus`);
  };

  const framed = (content: ReactNode) => (
    <MenuFormFrame title="Edit menu" text="Change this menu's details and who can see it. Its dishes stay as they are.">{content}</MenuFormFrame>
  );

  if (loading) return framed(
    <div className="mf-box mf-wait" role="status">
      <span className="mf-sr">Loading menu</span>
      {[1, 2, 3, 4].map((i) => <i key={i} aria-hidden="true" />)}
    </div>
  );
  if (notFound) return <NotFound context="owner" />;
  if (error) return framed(<LoadError message={error} onRetry={() => { setLoading(true); setError(""); setAttempt((n) => n + 1); }} />);
  if (!menu) return framed(<p className="text-red-600">Menu not found.</p>);

  // Send the menu's actual visibility: an edit must never publish a PRIVATE menu (AGF-S1-14)
  const initial: Partial<MenuDto> = {
    name: menu.name,
    menuTypeId: menu.menuTypeId ?? menu.menuType?.id,
    description: menu.description ?? "",
    nameAm: menu.nameAm ?? "", // AGF-S2-23
    visibility: menu.visibility,
    isActive: menu.active,
  };

  return framed(<MenuWizard initial={initial} onSave={handleSave} />);
}
