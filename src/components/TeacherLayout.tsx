import { Link, NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth";
import logoLight from "@/assets/logo-light.png";
import { LayoutDashboard, ListChecks, History, BarChart3, Settings, LogOut, Library, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Seo } from "@/components/Seo";

const main = [
  { to: "/app", icon: LayoutDashboard, key: "dashboard", end: true },
  { to: "/app/quizzes", icon: ListChecks, key: "my_quizzes" },
  { to: "/app/library", icon: Library, key: "library" },
  { to: "/app/games", icon: History, key: "hosted_games" },
  { to: "/app/analytics", icon: BarChart3, key: "analytics" },
];

const RAIL = "#2B3F45";
const LIME = "#A9CB1E";

// One rail item: icon over a short label. The page you're on gets a lime pill.
const RailLink = ({ to, end, icon: Icon, label }: { to: string; end?: boolean; icon: typeof LayoutDashboard; label: string }) => (
  <NavLink to={to} end={end}
    className={({ isActive }) => cn(
      "group flex flex-col items-center gap-1 rounded-2xl py-2.5 px-1 transition-colors",
      isActive ? "text-[#14282D]" : "text-white/75 hover:text-white hover:bg-white/10",
    )}
    style={({ isActive }) => (isActive ? { background: LIME } : undefined)}>
    <Icon className="h-[22px] w-[22px] shrink-0" strokeWidth={2.2} />
    <span className="text-[10px] md:text-[11px] font-bold text-center leading-tight w-full truncate">{label}</span>
  </NavLink>
);

const AppSidebar = () => {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate("/auth", { replace: true });
  };

  return (
    <aside className="sticky top-0 h-screen w-[4.25rem] md:w-[5.5rem] shrink-0 flex flex-col border-e-2 border-[hsl(var(--nb-border))]"
      style={{ background: RAIL }}>
      <Link to="/app" className="h-16 md:h-[4.5rem] shrink-0 grid place-items-center" aria-label="nefelha">
        <img src={logoLight} alt="nefelha" className="h-8 w-8 md:h-10 md:w-10 object-contain" />
      </Link>

      {/* the one thing a teacher starts here: a new quiz */}
      <div className="px-2 md:px-3 pb-3">
        <Link to="/app" title={ar ? "اختبار جديد" : "New quiz"} aria-label={ar ? "اختبار جديد" : "New quiz"}
          className="mx-auto h-11 w-11 md:h-12 md:w-12 grid place-items-center rounded-2xl border-2 border-[#14282D] shadow-[2px_2px_0_0_#14282D] transition-transform hover:-translate-y-0.5"
          style={{ background: LIME, color: "#14282D" }}>
          <Plus className="h-6 w-6" strokeWidth={3} />
        </Link>
      </div>

      <nav className="flex-1 flex flex-col gap-1 px-1.5 md:px-2 overflow-y-auto">
        {main.map(l => <RailLink key={l.to} to={l.to} end={l.end} icon={l.icon} label={t(l.key)} />)}
      </nav>

      <div className="flex flex-col gap-1 px-1.5 md:px-2 py-2 border-t border-white/10">
        <RailLink to="/app/settings" icon={Settings} label={t("settings")} />
        <button onClick={handleLogout}
          className="flex flex-col items-center gap-1 rounded-2xl py-2.5 px-1 text-white/55 hover:text-white hover:bg-white/10 transition-colors">
          <LogOut className="h-5 w-5 shrink-0" />
          <span className="text-[10px] md:text-[11px] font-bold leading-tight">{t("logout")}</span>
        </button>
      </div>
    </aside>
  );
};

export const TeacherLayout = () => {
  const location = useLocation();

  return (
    <>
      {/* Everything under /app is behind auth — a teacher's own dashboard,
          quiz editor, live game controls. None of it is content the public
          should land on from search, so the whole layout is noindex. */}
      <Seo
        path={location.pathname}
        titleAr="لوحة المعلم"
        titleEn="Teacher Dashboard"
        descriptionAr="لوحة تحكم المعلم في نفلها."
        descriptionEn="Teacher dashboard on nefelha."
        index={false}
      />
      <div className="min-h-screen bg-background flex w-full items-start">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <main className="flex-1 p-4 md:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
};
