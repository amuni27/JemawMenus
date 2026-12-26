import {lazy, Suspense} from 'react';
import {Navigate, Outlet, type RouteObject} from 'react-router-dom';
import RequireAuth from '../components/auth/RequireAuth.tsx';
import CustomerMenu from '../pages/customer/CustomerMenu.tsx';
import MenuItemDetail from "../pages/customer/MenuItemDetail.tsx";
import NotFound from "../components/NotFound.tsx";
import RouteError from "../components/RouteError.tsx";
import PageLoading from '../components/PageLoading.tsx';

// AGF-S2-40: guests scanning a QR code download only the guest pages, imported above. Every other page arrives when it is
// opened; a page that can't be loaded (for example after a new release) shows RouteError with its Reload button.
const Landing = lazy(() => import('../pages/public/Landing'));
const Login = lazy(() => import('../pages/public/Login'));
const RegisterWizard = lazy(() => import('../pages/public/RegisterWizard'));
const ForgotPassword = lazy(() => import('../pages/public/ForgotPassword'));
const ResetPassword = lazy(() => import('../pages/public/ResetPassword'));
const VerifyEmail = lazy(() => import('../pages/public/VerifyEmail'));
const AdminLayout = lazy(() => import('../components/layout/AdminLayout.tsx'));
const Dashboard = lazy(() => import('../pages/admin/Dashboard'));
const MenusListPage = lazy(() => import("../pages/menus/MenusListPage.tsx"));
const MenuCreatePage = lazy(() => import("../pages/menus/MenuCreatePage.tsx"));
const MenuDetailPage = lazy(() => import("../pages/menus/MenuDetailPage.tsx"));
const QRPage = lazy(() => import("../pages/menus/QRPage.tsx"));
const SpecialsPage = lazy(() => import("../pages/admin/SpecialsPage.tsx"));
const MenuEditPage = lazy(() => import("../pages/menus/MenuEditPage.tsx"));
const AccountPage = lazy(() => import("../pages/admin/AccountPage.tsx"));
const MenuPreviewPage = lazy(() => import("../pages/menus/MenuPreviewPage.tsx"));
const SuperAdminLogin = lazy(() => import("../pages/superadmin/SuperAdminLogin.tsx"));
const SuperAdminLayout = lazy(() => import("../pages/superadmin/SuperAdminLayout.tsx"));
const SuperAdminOverview = lazy(() => import("../pages/superadmin/SuperAdminOverview.tsx"));
const SuperAdminAuditLog = lazy(() => import("../pages/superadmin/SuperAdminAuditLog.tsx"));
const SuperAdminAds = lazy(() => import("../pages/superadmin/SuperAdminAds.tsx"));
const SuperAdminRestaurantAds = lazy(() => import("../pages/superadmin/SuperAdminRestaurantAds.tsx"));
const RestaurantAdsPage = lazy(() => import("../pages/admin/RestaurantAdsPage.tsx"));
const SubscriptionPlansPage = lazy(() => import("../pages/admin/SubscriptionPlansPage.tsx"));
const SuperAdminMonetization = lazy(() => import("../pages/superadmin/SuperAdminMonetization.tsx"));
const SuperAdminSubscriptions = lazy(() => import("../pages/superadmin/SuperAdminSubscriptions.tsx"));
const SuperAdminPlanRequests = lazy(() => import("../pages/superadmin/SuperAdminPlanRequests.tsx"));
const CheckoutReturn = lazy(() => import("../pages/billing/CheckoutReturn.tsx")); // AGF F4
const CheckoutCancelled = lazy(() => import("../pages/billing/CheckoutCancelled.tsx")); // AGF F4
const SuperAdminPrices = lazy(() => import("../pages/superadmin/SuperAdminPrices.tsx")); // AGF SA-P1
const SuperAdminExceptions = lazy(() => import("../pages/superadmin/SuperAdminExceptions.tsx")); // AGF EX-F
const SuperAdminExceptionDetail = lazy(() => import("../pages/superadmin/SuperAdminExceptionDetail.tsx")); // AGF EX-F
const SuperAdminMenuColors = lazy(() => import("../pages/superadmin/SuperAdminMenuColors.tsx")); // AGF-S2-62
const SuperAdminPublishingGate = lazy(() => import("../pages/superadmin/SuperAdminPublishingGate.tsx")); // AGF FE-4

// The app's route table, in its own module so route tests can use it (AGF-S2-29)
export const routes: RouteObject[] = [
    {
        // AGF-S2-33: branded error and not-found screens instead of the router's developer page
        errorElement: <RouteError/>,
        element: <Suspense fallback={<PageLoading fullPage/>}><Outlet/></Suspense>, // AGF-S2-40
        children: [
            {
                path: '/',
                element: <Landing/>,
            },
            {
                // AGF-S2-29: the invented pricing page is gone (D7); old links land on the home page
                path: '/pricing',
                element: <Navigate to="/" replace/>,
            },
            {
                path: '/auth/login',
                element: <Login/>,
            },
            {
                path: '/auth/forgot-password', // AGF-S2-13A
                element: <ForgotPassword/>,
            },
            {
                path: '/auth/reset-password',
                element: <ResetPassword/>,
            },
            {
                path: '/auth/verify-email', // AGF-S2-22
                element: <VerifyEmail/>,
            },
            {
                path: '/auth/register',
                element: <RegisterWizard/>,
            },
            // AGF F4 (register §84 D5): where Stripe Checkout returns the owner (the backend's configured success and cancel URLs)
            {
                path: '/billing/return',
                element: <RequireAuth><CheckoutReturn/></RequireAuth>,
            },
            {
                path: '/billing/cancelled',
                element: <RequireAuth><CheckoutCancelled/></RequireAuth>,
            },
            // AGF E4-M1: the platform Super Admin console (fixed paths outrank /:tenantSlug)
            {
                path: '/super-admin/login',
                element: <SuperAdminLogin/>,
            },
            {
                path: '/super-admin',
                element: <SuperAdminLayout/>,
                children: [
                    {index: true, element: <SuperAdminOverview/>},
                    {path: 'monetization', element: <SuperAdminMonetization/>},
                    {path: 'subscriptions', element: <SuperAdminSubscriptions/>},
                    {path: 'plan-requests', element: <SuperAdminPlanRequests/>},
                    {path: 'prices', element: <SuperAdminPrices/>}, // AGF SA-P1: paid-plan prices
                    {path: 'exceptions', element: <SuperAdminExceptions/>}, // AGF EX-F
                    {path: 'exceptions/:id', element: <SuperAdminExceptionDetail/>},
                    {path: 'ads', element: <SuperAdminAds/>},
                    {path: 'restaurant-ads', element: <SuperAdminRestaurantAds/>}, // AGF E4-M8
                    {path: 'publishing-gate', element: <SuperAdminPublishingGate/>}, // AGF FE-4: dry run and sign-off (read only)
                    {path: 'menu-colors', element: <SuperAdminMenuColors/>}, // AGF-S2-62
                    {path: 'audit', element: <SuperAdminAuditLog/>},
                ],
            },
            // Tenant routes (simulate subdomain with :tenantSlug)
            {
                path: '/:tenantSlug',
                children: [
                    // AGF-S2-33 (D-NF-1): a bare business URL opens that restaurant's menu
                    {index: true, element: <Navigate to="menu" replace/>},
                    {
                        path: 'menu',
                        element: <CustomerMenu/>,
                        children: [
                            { path: "item/:itemId", element: <MenuItemDetail /> }, // child view
                        ],

                    },
                    {
                        // AGF-S2-17: owner-only guest view of one menu; signed-in owners only, outside the admin layout
                        path: 'admin/menus/:menuId/preview',
                        element: <RequireAuth><MenuPreviewPage/></RequireAuth>,
                        children: [
                            {path: 'item/:itemId', element: <MenuItemDetail/>},
                        ],
                    },
                    {
                        path: 'admin',
                        element: <RequireAuth><AdminLayout/></RequireAuth>,
                        children: [
                            {index: true, element: <Dashboard/>},
                            {path: 'qrcode', element: <QRPage/>},
                            {path: 'specials', element: <SpecialsPage/>}, // AGF-S2-25
                            {path: 'ads', element: <RestaurantAdsPage/>}, // AGF E4-M8: the owner's own ads (Model 3)
                            {path: 'plans', element: <SubscriptionPlansPage/>}, // ONB Phase 1: Subscription & Plans
                            {
                                path: 'menus',
                                children: [
                                    {index: true, element: <MenusListPage/>},
                                    {path: 'new', element: <MenuCreatePage/>},
                                    {path: ':menuId', element: <MenuDetailPage/>},
                                    {path: ':menuId/edit', element: <MenuEditPage/>},
                                ],
                            },
                            {path: 'menus/new', element: <MenuCreatePage/>},
                            {path: 'account', element: <AccountPage/>},
                            // AGF-S2-33: unknown owner URLs (inside the guard, so signed-out visitors still see login)
                            {path: '*', element: <NotFound context="owner"/>},
                        ],
                    },
                ],
            },
            {path: '*', element: <NotFound context="public"/>},
        ],
    },
];
