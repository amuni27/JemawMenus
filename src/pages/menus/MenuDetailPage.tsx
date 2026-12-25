import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Menu } from "../../types/menu";
import CategoryPanel from "../../components/menu/CategoryPanel.tsx";
import ItemsPanel from "../../components/menu/ItemsPanel.tsx";
import Button from "../../components/ui/Button";
import CategoryModal from "../../components/menu/CategoryModal.tsx";
import ItemModal from "../../components/menu/ItemModal.tsx";
import { useCategories } from "../../hooks/useCategories";
import menuApi from "../../api/menuApi";
import { useItems } from "../../hooks/useItems.ts";
import LoadError from "../../components/ui/LoadError";
import { MenuColorsLink } from "../../components/menu/MenuColorsEntry";
import MenuStatusBadge from "../../components/menu/MenuStatusBadge";
import { errorMessage, isNotFound } from "../../utils/errorMessage";
import NotFound from "../../components/NotFound";
import MarkAllAvailableDialog from "../../components/menu/MarkAllAvailableDialog";
import { useToast } from "../../components/ui/ToastContext";
import { usePublishPermission } from "../../hooks/usePublishPermission";
import PublishRefusalNotice, { PublishNeedsPlanHint } from "../../components/menu/PublishRefusalNotice";
import UnpublishWarningDialog from "../../components/menu/UnpublishWarningDialog";
import { publishRefusal, type PublishRefusal } from "../../utils/publishRefusal";

export default function MenuDetailPage() {
  const { menuId } = useParams<{ menuId: string }>();

  const [loading, setLoading] = useState(true);
  const [menu, setMenu] = useState<Menu | null>(null);
  const categories = useCategories(menuId);
  // ✅ UPDATED: include presign + confirm from hook
  const {
    items,
    toggleStatus,
    toggleSoldOut,
    markAllAvailable,
    deleteItem,
    createItem,
    updateItem,
    setItemOrder,
    presignItemImage,
    confirmItemImage,
    removeItemImage,
  } = useItems(menuId);

  const [error, setError] = useState<string>("");
  const [notFound, setNotFound] = useState(false); // AGF-S2-33
  const [attempt, setAttempt] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");
  // AGF FE-3: a publish refusal (plan or verification) and the unpublish warning while publishing needs a plan
  const [refusal, setRefusal] = useState<{ kind: PublishRefusal; message?: string } | null>(null);
  const [unpublishWarning, setUnpublishWarning] = useState(false);
  const { publishAllowed, plansVisible } = usePublishPermission();
  // AGF-S2-19: mark every sold-out item of this menu available
  const toast = useToast();
  const soldOutCount = items.filter((i) => i.status === "OUT_OF_STOCK").length;
  const [markAllOpen, setMarkAllOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [markAllError, setMarkAllError] = useState("");

  const confirmMarkAll = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    setMarkAllError("");
    try {
      const updated = await markAllAvailable();
      setMarkAllOpen(false);
      toast(`${updated} item${updated === 1 ? "" : "s"} marked available`);
    } catch (err) {
      setMarkAllError(errorMessage(err, "Couldn't mark the items as available. The list shows the current state."));
    } finally {
      setMarkingAll(false);
    }
  };

  // modal states
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [itemModalOpen, setItemModalOpen] = useState(false);

  useEffect(() => {
    if (!menuId) return;

    let alive = true;
    setLoading(true);
    setError("");

    menuApi
        .getMenu(menuId)
        .then((m) => {
          if (!alive) return;
          setMenu(m.data);
        })
        .catch((err: any) => {
          if (!alive) return;
          setNotFound(isNotFound(err));
          setError(errorMessage(err, "Failed to load menu"));
          setMenu(null);
        })
        .finally(() => {
          if (!alive) return;
          setLoading(false);
        });

    return () => {
      alive = false;
    };
  }, [menuId, attempt]);

  // Publish / unpublish from the header (AGF-S1-15)
  const togglePublished = async () => {
    if (!menu || !menuId) return;
    setPublishing(true);
    setPublishError("");
    setRefusal(null);
    try {
      const res = await menuApi.updateMenu(menuId, { isActive: !menu.active } as Partial<Menu>);
      setMenu((m) => (m ? { ...m, ...res?.data, active: res?.data?.active ?? !m.active } : m));
    } catch (err) {
      // AGF FE-3: plan and verification refusals get their own notice; everything else as before
      const kind = publishRefusal(err);
      if (kind) setRefusal({ kind, message: (err as { response?: { data?: { message?: string } } }).response?.data?.message });
      else setPublishError(errorMessage(err, "Failed to update the menu"));
    } finally {
      setPublishing(false);
      setUnpublishWarning(false);
    }
  };

  // AGF FE-3 (B-6): warn before unpublishing only when the backend says publishing needs a plan
  const onPublishClick = () => {
    if (menu?.active && publishAllowed === false) setUnpublishWarning(true);
    else togglePublished();
  };

  if (loading) return <p className="p-6">Loading...</p>;
  if (notFound) return <NotFound context="owner" />;
  if (error) return <div className="p-6"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>;
  if (!menu) return <p className="p-6 text-red-600">Menu not found.</p>;

  return (
      <div>
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <nav className="mb-1 text-sm text-gray-500">
              <Link to={`/${menu.businessId}/admin/menus`} className="hover:underline">
                Menus
              </Link>
              <span className="mx-1">/</span>
              <span>{menu.name}</span>
            </nav>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-bold">{menu.name}</h2>
              <MenuStatusBadge menu={menu} />
            </div>
            {publishError && <p role="alert" className="mt-1 text-sm text-red-600">{publishError}</p>}
            {refusal && (
                <div className="mt-2 max-w-xl">
                  <PublishRefusalNotice kind={refusal.kind} message={refusal.message} businessId={menu.businessId} plansVisible={plansVisible} />
                </div>
            )}
            {!refusal && !menu.active && publishAllowed === false && (
                <PublishNeedsPlanHint businessId={menu.businessId} plansVisible={plansVisible} />
            )}
          </div>

          {/* wraps on phones: the header has five actions since S2-17 / S2-19 */}
          <div className="flex flex-wrap gap-2">
            {/* AGF-S2-17: see the menu as guests will, whatever its publish state */}
            <Link
                to={`/${menu.businessId}/admin/menus/${menu.id}/preview`}
                className="inline-flex items-center rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Preview
            </Link>
            {/* AGF-S2-41: hidden unless menu palettes are on */}
            <MenuColorsLink
                businessId={menu.businessId}
                menuId={menu.id}
                className="inline-flex items-center rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            />
            <Button variant="secondary" onClick={onPublishClick} disabled={publishing}>
              {menu.active ? "Unpublish" : "Publish"}
            </Button>
            <Button
                variant="secondary"
                onClick={() => { setMarkAllError(""); setMarkAllOpen(true); }}
                disabled={soldOutCount === 0}
                title={soldOutCount === 0 ? "No sold-out items in this menu" : undefined}
            >
              Mark all available
            </Button>
            <Button variant="secondary" onClick={() => setCategoryModalOpen(true)}>
              + Add Category
            </Button>
            <Button onClick={() => setItemModalOpen(true)}>+ Add Item</Button>
          </div>
        </div>

        {/* Main grid */}
        <div className="grid gap-6 md:grid-cols-[260px_1fr]">
          <aside className="h-fit">
            <CategoryPanel
                menuId={menuId}
                categories={categories.categories}
                loading={categories.loading}
                error={categories.error}
                onCreate={categories.createCategory}
                onUpdate={categories.updateCategory}
                onDelete={categories.deleteCategory}
                onToggleActive={categories.setCategoryActive}
                onReorder={categories.setCategoryOrder}
            />
          </aside>

          <section>
            <ItemsPanel
                menuId={menuId}
                categories={categories.categories}
                items={items}
                toggleStatus={toggleStatus}
                toggleSoldOut={toggleSoldOut}
                deleteItem={deleteItem}
                onReorderItems={setItemOrder}
                onUpdate={updateItem}
                onCreate={createItem}
                onPresignImage={presignItemImage}
                onConfirmImage={confirmItemImage}
                onRemoveImage={removeItemImage}
                currency={menu.currency}
            />
          </section>
        </div>

        {/* Modals */}
        <CategoryModal
            open={categoryModalOpen}
            onClose={() => setCategoryModalOpen(false)}
            menuId={menuId}
            onCreate={categories.createCategory}
            onUpdate={categories.updateCategory}
        />

        <ItemModal
            currency={menu.currency}
            open={itemModalOpen}
            onClose={() => setItemModalOpen(false)}
            menuId={menuId}
            categories={categories.categories}
            onUpdate={updateItem}
            onCreate={createItem}
            onPresignImage={presignItemImage}
            onConfirmImage={confirmItemImage}
        />
        <UnpublishWarningDialog
            open={unpublishWarning}
            busy={publishing}
            onKeep={() => setUnpublishWarning(false)}
            onUnpublish={togglePublished}
        />
        <MarkAllAvailableDialog
            open={markAllOpen}
            count={soldOutCount}
            busy={markingAll}
            error={markAllError}
            onClose={() => setMarkAllOpen(false)}
            onConfirm={confirmMarkAll}
        />
      </div>
  );
}
