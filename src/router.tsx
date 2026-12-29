/**
 * One SPA, code-split by route (PDF §5): owner dashboard, staff screen, customer pages, admin.
 * Preview/demo builds use hash routing so the bundle works from any static host.
 */
import { lazy, Suspense, type ReactNode } from "react";
import { createBrowserRouter, createHashRouter, Outlet } from "react-router";
import { AuthProvider, RequireRole } from "./auth/AuthProvider";
import { RouteError } from "./components/layout/RouteError";
import { USE_MOCKS } from "./api/client";


const Home = lazy(() => import("./features/Home"));
const Workflow = lazy(() => import("./features/Workflow"));
const Login = lazy(() => import("./features/auth/Login"));
const Signup = lazy(() => import("./features/auth/Signup"));
const AcceptInvite = lazy(() => import("./features/auth/AcceptInvite"));
const OwnerLayout = lazy(() => import("./components/layout/OwnerLayout"));
const Dashboard = lazy(() => import("./features/owner/Dashboard"));
const Customers = lazy(() => import("./features/owner/Customers"));
const Campaigns = lazy(() => import("./features/owner/Campaigns"));
const Loyalty = lazy(() => import("./features/owner/Loyalty"));
const Team = lazy(() => import("./features/owner/Team"));
const Wallet = lazy(() => import("./features/owner/Wallet"));
const Subscription = lazy(() => import("./features/owner/Subscription"));
const Activity = lazy(() => import("./features/owner/Activity"));
const QrStandee = lazy(() => import("./features/owner/QrStandee"));
const Settings = lazy(() => import("./features/owner/Settings"));
const StaffScreen = lazy(() => import("./features/staff/StaffScreen"));
const Join = lazy(() => import("./features/customer/Join"));
const CustomerLogin = lazy(() => import("./features/customer/CustomerLogin"));
const MyPoints = lazy(() => import("./features/customer/MyPoints"));
const AdminLayout = lazy(() => import("./components/layout/AdminLayout"));
const AdminShops = lazy(() => import("./features/admin/AdminShops"));
const AdminPricing = lazy(() => import("./features/admin/AdminPricing"));
const AdminTemplates = lazy(() => import("./features/admin/AdminTemplates"));
const DevDock = lazy(() => import("./features/dev/DevDock").then((m) => ({ default: m.DevDock })));
const DevInbox = lazy(() => import("./features/dev/DevInbox"));

function Root() {
  return (
    <AuthProvider>
      <Suspense fallback={<div className="grid h-dvh place-items-center text-sm text-muted-foreground">Loading…</div>}>
        <Outlet />
      </Suspense>
      {(USE_MOCKS || import.meta.env.DEV) && <Suspense><DevDock /></Suspense>}
    </AuthProvider>
  );
}
const guard = (roles: Parameters<typeof RequireRole>[0]["roles"], el: ReactNode) => <RequireRole roles={roles}>{el}</RequireRole>;

const routes = [
  {
    element: <Root />,
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/workflow", element: <Workflow /> },
      { path: "/login", element: <Login /> },
      { path: "/signup", element: <Signup /> },
      { path: "/accept-invite", element: <AcceptInvite /> },
      {
        path: "/app",
        element: guard(["owner"], <OwnerLayout />),
        children: [
          { index: true, element: <Dashboard /> },
          { path: "customers", element: <Customers /> },
          { path: "campaigns", element: <Campaigns /> },
          { path: "loyalty", element: <Loyalty /> },
          { path: "team", element: <Team /> },
          { path: "wallet", element: <Wallet /> },
          { path: "subscription", element: <Subscription /> },
          { path: "activity", element: <Activity /> },
          { path: "qr", element: <QrStandee /> },
          { path: "settings", element: <Settings /> },
        ],
      },
      { path: "/staff", element: guard(["staff", "owner"], <StaffScreen />) },
      { path: "/c/:slug/join", element: <Join /> },
      { path: "/me/login", element: <CustomerLogin /> },
      { path: "/me", element: guard(["customer"], <MyPoints />) },
      {
        path: "/admin",
        element: guard(["super_admin"], <AdminLayout />),
        children: [
          { index: true, element: <AdminShops /> },
          { path: "pricing", element: <AdminPricing /> },
          { path: "templates", element: <AdminTemplates /> },
        ],
      },
      { path: "/dev/inbox", element: <DevInbox /> },
    ],
  },
];

const useHash = import.meta.env.MODE === "preview" || import.meta.env.VITE_ROUTER === "hash";
export const router = useHash ? createHashRouter(routes) : createBrowserRouter(routes);
