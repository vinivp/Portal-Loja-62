import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BriefcaseBusiness,
  Cake,
  Calculator,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Clock,
  Database,
  ExternalLink,
  FileText,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  NotebookPen,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  Utensils,
  X,
} from "lucide-react";
import { signInPortal, signOutPortal, subscribePortalAuth, listAccessAccounts, changeAccess, setAccessPassword, type AccessAccount } from "./cloudflare";
import { editStillCurrent, mergeDays, profileFor, reservedProfile, profiles, portalModules } from "./portal";
import type {
  BirthdayEntry, MenuDay, MenuMonth, MonthlyBoard, Permission, PortalData, PortalUser, RoleName, VacationEntry,
} from "./portal";
import { usePortal, type StateUpdate, type SyncStatus } from "./usePortal";
import { calculateShift, currentVacations, storeDate, shiftOptions, type ShiftMinutes } from "./rotina";
import { PosterOrderTool } from "./PosterOrderTool";
import { generatePassword, recommendedPasswordLength } from "./password";
import { readMenuPdf } from "./readMenuPdf";
import { formatMenuItemCase, PDF_MENU_ITEMS_PER_DAY, type ParsedPdfMenu } from "./menuPdf";
import "./App.css";

type CartazistaTab = "orders" | "notes" | "tools";
type NoteDraft = { original: string; text: string };
type PageKey =
  | "dashboard"
  | "cartazista"
  | "vacations"
  | "birthdays"
  | "menu"
  | "calculators"
  | "apex"
  | "scale"
  | "admin-vacations"
  | "admin-birthdays"
  | "admin-menu"
  | "admin-users";

function pageEnabled(page: PageKey): boolean {
  if (page === "vacations" || page === "admin-vacations") return portalModules.vacations;
  if (page === "menu" || page === "admin-menu") return portalModules.menus;
  if (page === "birthdays" || page === "admin-birthdays") return portalModules.birthdays;
  return true;
}

type SidebarItem =
  | { type: "page"; key: PageKey; label: string; icon: ReactNode }
  | { type: "external"; key: string; label: string; href: string; icon: ReactNode };

const cartazistaExternalTools = [
  {
    id: "smarket",
    title: "Smarket",
    href: "https://savegnago.smarketsolutions.com.br/login",
    renderIcon: (size: number) => <Palette size={size} />,
  },
  {
    id: "apex",
    title: "Apex",
    href: "https://apex.savegnago.com.br/apex/f?p=107:login::::::",
    renderIcon: (size: number) => <ExternalLink size={size} />,
  },
  {
    id: "portal-savegnago",
    title: "Portal Antigo",
    href: "https://portal.savegnago.com.br",
    renderIcon: (size: number) => <Home size={size} />,
  },
  {
    id: "dtfaceum",
    title: "DTFaceum",
    href: "https://dtfaceum.com/gruposavegnago",
    renderIcon: (size: number) => <UserCog size={size} />,
  },
  {
    id: "adobe",
    title: "Adobe",
    href: "https://www.adobe.com/home",
    renderIcon: (size: number) => <FileText size={size} />,
  },
  {
    id: "portal-colaborador",
    title: "Portal Novo",
    href: "https://portaldocolaborador.savegnago.com.br/portal/01/ISPortalColaborador",
    renderIcon: (size: number) => <ExternalLink size={size} />,
  },
] as const;

const generalSidebarExternalToolIds = ["dtfaceum", "portal-savegnago", "portal-colaborador", "apex"];

type VacationForm = {
  person: string;
  sector: string;
  startDate: string;
  endDate: string;
  returnDate: string;
  status: VacationEntry["status"];
  notes: string;
};

type BirthdayForm = {
  person: string;
  sector: string;
  birthday: string;
  message: string;
};

type MenuDayForm = {
  date: string;
  title: string;
  itemsText: string;
  notes: string;
};

const months = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const emptyVacationForm: VacationForm = {
  person: "",
  sector: "",
  startDate: "",
  endDate: "",
  returnDate: "",
  status: "Programado",
  notes: "",
};

const emptyBirthdayForm: BirthdayForm = {
  person: "",
  sector: "",
  birthday: "",
  message: "",
};

const emptyMenuDayForm: MenuDayForm = {
  date: "",
  title: "",
  itemsText: "",
  notes: "",
};

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatDate(value: string) {
  if (!value) return "Não informado";
  const date = new Date(`${value}T12:00:00`);
  return new Intl.DateTimeFormat("pt-BR").format(date);
}

function sortBoards<T>(boards: MonthlyBoard<T>[]) {
  return [...boards].sort((a, b) => b.year - a.year || b.month - a.month);
}

function hasLeaderAccess(user: PortalUser) {
  return user.permission === "Admin" || user.permission === "Lider";
}

function hasAdminAccess(user: PortalUser) {
  return user.permission === "Admin";
}

function fieldLabel(permission: Permission) {
  if (permission === "Admin") return "Acesso total";
  if (permission === "Lider") return "Portal dos líderes";
  return "Consulta";
}

function getCurrentYear() {
  return storeDate().year;
}

function getLatestMenuMonthWithDays(menus: MenuMonth[]) {
  return [...menus]
    .filter((board) => board.days.length > 0)
    .sort((a, b) => b.year - a.year || b.month - a.month)[0];
}

function StatCard({
  icon,
  label,
  value,
  tone,
  detail,
}: {
  detail?: string;
  icon: ReactNode;
  label: string;
  value: string;
  tone?: "green" | "red" | "yellow";
}) {
  return (
    <div className={`stat-card ${tone ?? ""}`}>
      <span className="stat-icon">{icon}</span>
      <div>
        <strong>{value}</strong>
        {detail && <small className="day-offset">{detail}</small>}
        <span>{label}</span>
      </div>
    </div>
  );
}

function SectionHeader({
  icon,
  title,
  subtitle,
  action,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-header">
      <div>
        <span className="section-kicker">{icon}</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}

function PortalSyncScreen({ error }: { error: string }) {
  return (
    <main className="portal-sync-screen" aria-live="polite">
      <div>
        <img src="/imagem/LogoApp.png" alt="Portal do Cartazista" />
        {!error && <span className="sync-loader" aria-hidden="true" />}
        <h1>{error ? "Não foi possível sincronizar" : "Atualizando o portal"}</h1>
        <p>{error || "Buscando suas informações e ferramentas."}</p>
        {error && (
          <button className="primary-button" type="button" onClick={() => window.location.reload()}>
            <RotateCcw size={17} /> Tentar novamente
          </button>
        )}
        {error && <button type="button" className="ghost-button" onClick={() => void signOutPortal()}>Voltar ao login</button>}
      </div>
    </main>
  );
}

const portalSignatureText =
  "Projeto independente criado por Vinicius Viana para profissionais de cartazeamento. Sem vínculo oficial com redes de varejo.";

function PortalSignature({ className = "" }: { className?: string }) {
  return <p className={["portal-signature", className].filter(Boolean).join(" ")}>{portalSignatureText}</p>;
}

function getLoginErrorMessage(loginError: unknown) {
  const fallback = "Não foi possível acessar o portal. Confira o e-mail e a senha.";
  const code =
    typeof loginError === "object" && loginError !== null && "code" in loginError
      ? String((loginError as { code?: unknown }).code)
      : "";
  if (code === "rate-limited") {
    return "Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.";
  }

  if (code === "network" || code === "unavailable") {
    return "Sem conexão com o portal. Verifique a internet e tente novamente.";
  }

  if (code === "permission-denied") {
    return "Este acesso foi desativado. Fale com o administrador do portal.";
  }

  return fallback;
}

function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError("");
    try {
      await signInPortal(email.trim().toLowerCase(), password);
    } catch (err) {
      setError(getLoginErrorMessage(err));
    } finally {
      setPassword("");
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-screen">
      <div className="login-visual">
        <img src="/imagem/LogoApp.png" alt="Portal do Cartazista" />
        <div>
          <h1>Portal do Cartazista</h1>
          <span className="login-eyebrow">PRODUÇÃO VISUAL · VAREJO</span>
          <p>Organize pedidos, prepare materiais e tenha suas ferramentas de cartazeamento em um só lugar.</p>
        </div>
      </div>
      <form className="login-panel" onSubmit={submit}>
        <span className="section-kicker">
          <KeyRound size={18} /> Acesso do portal
        </span>
        <h2>Entrar</h2>
        <label>
          E-mail
          <input disabled={isSubmitting} value={email} onChange={(event) => setEmail(event.target.value)} type="email" name="email" autoComplete="username" required />
        </label>
        <label>
          Senha
          <input disabled={isSubmitting} value={password} onChange={(event) => setPassword(event.target.value)} type="password" name="password" autoComplete="current-password" required />
        </label>
        {error && <div role="alert" className="form-error">{error}</div>}
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          <ShieldCheck size={18} /> {isSubmitting ? "Validando..." : "Acessar portal"}
        </button>
        <div className="quick-users">
          <span>Perfis de acesso</span>
          {profiles.map((user) => (
            <button
              key={user.id}
              aria-pressed={user.email === email}
              disabled={isSubmitting}
              type="button"
              onClick={() => {
                setEmail(user.email);
                setPassword("");
                setError("");
              }}
            >
              {user.roleName === "Lider" ? "Líder" : user.roleName}
            </button>
          ))}
        </div>
        <PortalSignature className="login-signature" />
      </form>
    </main>
  );
}

function PortalShell({
  user,
  activePage,
  setActivePage,
  onLogout,
  syncStatus,
  children,
}: {
  user: PortalUser;
  activePage: PageKey;
  setActivePage: (page: PageKey) => void;
  onLogout: () => void;
  syncStatus: SyncStatus;
  children: ReactNode;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const menuClose = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const toggle = menuToggle.current;
    menuClose.current?.focus({ preventScroll: true });
    const desktopQuery = window.matchMedia("(min-width: 761px)");
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileMenuOpen(false);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    desktopQuery.addEventListener("change", closeOnDesktop);

    return () => {
      document.body.style.overflow = previousOverflow;
      toggle?.focus({ preventScroll: true });
      window.removeEventListener("keydown", closeOnEscape);
      desktopQuery.removeEventListener("change", closeOnDesktop);
    };
  }, [mobileMenuOpen]);

  const generalItems: SidebarItem[] = [
    { type: "page", key: "dashboard", label: "Início", icon: <LayoutDashboard size={18} /> },
    { type: "page", key: "cartazista", label: "Cartazes e ferramentas", icon: <Palette size={18} /> },
    { type: "page", key: "calculators", label: "Calculadora de ponto", icon: <Calculator size={18} /> },
  ];
  const teamItems: SidebarItem[] = [
    { type: "page", key: "vacations", label: "Férias Mensais", icon: <CalendarRange size={18} /> },
    { type: "page", key: "birthdays", label: "Aniversariantes", icon: <Cake size={18} /> },
    { type: "page", key: "menu", label: "Cardápio", icon: <Utensils size={18} /> },
  ];
  const systemLinks: SidebarItem[] = generalSidebarExternalToolIds.flatMap((toolId) => {
    const tool = cartazistaExternalTools.find((item) => item.id === toolId);
    return tool && (tool.id !== "apex" || hasLeaderAccess(user)) ? [{
      type: "external" as const,
      key: `external-${tool.id}`,
      label: tool.title,
      href: tool.href,
      icon: tool.renderIcon(18),
    }] : [];
  });
  const leaderItems: SidebarItem[] = [
    { type: "page", key: "scale", label: "Escala 5x2", icon: <ClipboardList size={18} /> },
  ];
  const adminItems: SidebarItem[] = [
    { type: "page", key: "admin-vacations", label: "Admin Férias", icon: <CalendarDays size={18} /> },
    { type: "page", key: "admin-birthdays", label: "Admin Aniversários", icon: <Cake size={18} /> },
    { type: "page", key: "admin-menu", label: "Admin Cardápio", icon: <Utensils size={18} /> },
    { type: "page", key: "admin-users", label: "Usuários", icon: <UserCog size={18} /> },
  ];

  function renderNavItem(item: SidebarItem) {
    if (item.type === "external") {
      return (
        <a key={item.key}
          className="nav-button"
          href={item.href}
          onClick={() => setMobileMenuOpen(false)}
          rel="noreferrer"
          target="_blank"
        >
          {item.icon}
          {item.label}
        </a>
      );
    }

    return (
      <button key={item.key}
        aria-current={activePage === item.key ? "page" : undefined}
        className={activePage === item.key ? "nav-button active" : "nav-button"}
        onClick={() => {
          setActivePage(item.key);
          setMobileMenuOpen(false);
        }}
        type="button"
      >
        {item.icon}
        {item.label}
      </button>
    );
  }

  return (
    <div className="portal-shell">
      <button
        aria-hidden="true"
        tabIndex={-1}
        className={mobileMenuOpen ? "sidebar-backdrop open" : "sidebar-backdrop"}
        onClick={() => setMobileMenuOpen(false)}
        type="button"
      />
      <aside id="menu-principal" className={mobileMenuOpen ? "sidebar open" : "sidebar"}>
        <div className="sidebar-header">
          <button
            className="brand"
            onClick={() => {
              setActivePage("dashboard");
              setMobileMenuOpen(false);
            }}
            type="button"
          >
            <img src="/imagem/LogoApp.png" alt="" />
            <div>
              <strong>Portal do Cartazista</strong>
              <span>{fieldLabel(user.permission)}</span>
            </div>
          </button>
          <button
            aria-label="Fechar menu"
            ref={menuClose}
            className="sidebar-close-button"
            onClick={() => setMobileMenuOpen(false)}
            title="Fechar menu"
            type="button"
          >
            <X size={20} />
          </button>
        </div>

        <nav>
          <span className="nav-title">Área de trabalho</span>
          {generalItems.map(renderNavItem)}
          {teamItems.some(item => item.type !== "page" || pageEnabled(item.key)) && <>
            <span className="nav-title">Recursos de apoio</span>
            {teamItems.filter(item => item.type !== "page" || pageEnabled(item.key)).map(renderNavItem)}
          </>}
          <span className="nav-title">Sistemas externos</span>
          {systemLinks.map(renderNavItem)}

          {hasLeaderAccess(user) && (
            <>
              <span className="nav-title">Líderes</span>
              {leaderItems.map(renderNavItem)}
            </>
          )}

          {hasAdminAccess(user) && (
            <>
              <span className="nav-title">Admin</span>
              {adminItems.filter(item => item.type !== "page" || pageEnabled(item.key)).map(renderNavItem)}
              <div className={`sidebar-sync-status ${syncStatus.mode}`} title={syncStatus.detail}>
                <Database size={17} />
                <span>
                  <strong>Status do sistema</strong>
                  {syncStatus.label}
                </span>
              </div>
            </>
          )}
        </nav>
      </aside>

      <div className="main-area" inert={mobileMenuOpen}>
        <header className="topbar">
          <div className="topbar-title">
            <img className="topbar-logo" src="/imagem/LogoApp.png" alt="" />
            <span>Portal do Cartazista</span>
          </div>
          <div className="user-chip">
            <span>
              <strong>{user.name}</strong>
              <small>{user.roleName === "Lider" ? "Líder" : user.roleName} · {user.permission === "Lider" ? "Líder" : user.permission}</small>
            </span>
            <button
              ref={menuToggle}
              aria-controls="menu-principal"
              aria-expanded={mobileMenuOpen}
              aria-label="Abrir menu"
              className="mobile-menu-button"
              onClick={() => setMobileMenuOpen(true)}
              title="Abrir menu"
              type="button"
            >
              <MenuIcon size={21} />
            </button>
            <button type="button" disabled={syncStatus.mode === "connecting"} onClick={onLogout} aria-label="Sair" title="Sair">
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main className="content">
          {syncStatus.mode === "error" && <div role="alert" className="form-error save-alert">{syncStatus.label} · {syncStatus.detail}</div>}
          {syncStatus.mode === "connecting" && <div role="status" className="notice save-alert">Salvando alterações…</div>}
          <div className="portal-section" inert={syncStatus.mode === "connecting"}>{children}</div>
          <PortalSignature />
        </main>
      </div>
    </div>
  );
}

function Dashboard({
  user,
  openOrders,
  openNotes,
  openTools,
  vacations,
  birthdays,
  menus,
  setActivePage,
}: {
  user: PortalUser;
  openOrders: () => void;
  openNotes: () => void;
  openTools: () => void;
  vacations: MonthlyBoard<VacationEntry>[];
  birthdays: MonthlyBoard<BirthdayEntry>[];
  menus: MenuMonth[];
  setActivePage: (page: PageKey) => void;
}) {
  const [today, setToday] = useState(() => storeDate());
  useEffect(() => {
    const refresh = () => {
      const next = storeDate();
      setToday(previous => previous.iso === next.iso ? previous : next);
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const activeVacationCount = currentVacations(vacations, today.iso).length;
  const monthBirthdayCount = birthdays
    .filter(board => board.month === today.month && board.year === today.year)
    .reduce((count, board) => count + board.entries.length, 0);
  const latestMenuMonth = getLatestMenuMonthWithDays(menus);
  const monthMenuCount = latestMenuMonth?.days.length ?? 0;
  const menuCountLabel = latestMenuMonth
    ? `${monthMenuCount === 1 ? "dia" : "dias"} no cardápio de ${months[latestMenuMonth.month].toLowerCase()}/${latestMenuMonth.year}`
    : "dias de cardápio cadastrados";

  const shortcuts: { page: PageKey; icon: ReactNode; title: string; text: string }[] = [
    {
      page: "vacations",
      icon: <CalendarRange />,
      title: "Férias mensais",
      text: "Veja saídas, retornos e observações por mês.",
    },
    {
      page: "birthdays",
      icon: <Cake />,
      title: "Aniversariantes",
      text: "Consulte quem comemora aniversário no mês.",
    },
    {
      page: "menu",
      icon: <Utensils />,
      title: "Cardápio",
      text: "Acompanhe o cardápio diário e meses importados.",
    },
  ];

  return (
    <>
      <SectionHeader
        icon={<Home size={18} />}
        title={`Olá, ${user.name.split(" ")[0]}`}
        subtitle={`${today.day} de ${months[today.month].toLowerCase()} de ${today.year} · Seu espaço de trabalho`}
      />
      <section className="order-shortcut" aria-labelledby="pedido-titulo">
        <div className="order-shortcut-icon"><ClipboardList size={28} aria-hidden="true" /></div>
        <div>
          <h2 id="pedido-titulo">Pedido de cartaz</h2>
          <p>Organize redutores, tamanhos e preços em uma lista pronta para produção.</p>
        </div>
        <button type="button" onClick={openOrders}>
          Abrir pedido <ArrowRight size={18} aria-hidden="true" />
        </button>
      </section>
      <section className="workbench-grid" aria-label="Ferramentas do cartazista">
        <button className="shortcut-card" type="button" onClick={openTools}>
          <span><Palette /></span><strong>Ferramentas de produção</strong><p>Atalhos para os sistemas de cartazes e design.</p>
        </button>
        <button className="shortcut-card" type="button" onClick={openNotes}>
          <span><NotebookPen /></span><strong>Anotações</strong><p>Registre lembretes, demandas e ideias de trabalho.</p>
        </button>
        <button className="shortcut-card" type="button" onClick={() => setActivePage("calculators")}>
          <span><Calculator /></span><strong>Calculadora de ponto</strong><p>Calcule horários, intervalos e saída do turno.</p>
        </button>
      </section>
      {Object.values(portalModules).some(Boolean) && <>
      <h2 className="support-heading">Recursos de apoio</h2>
      <div className="stats-grid support-stats">
        {portalModules.vacations && <StatCard icon={<CalendarRange size={22} />} label={activeVacationCount === 1 ? "pessoa de férias pelo calendário" : "pessoas de férias pelo calendário"} value={`${activeVacationCount}`} />}
        {portalModules.birthdays && <StatCard icon={<Cake size={22} />} label={monthBirthdayCount === 1 ? "aniversário neste mês" : "aniversários neste mês"} value={`${monthBirthdayCount}`} tone="yellow" />}
        {portalModules.menus && <StatCard icon={<Utensils size={22} />} label={menuCountLabel} value={`${monthMenuCount}`} tone="green" />}
        <StatCard icon={<ShieldCheck size={22} />} label="nível de permissão" value={user.permission} tone="red" />
      </div>

      <section className="dashboard-grid">
        {shortcuts.filter(shortcut => pageEnabled(shortcut.page)).map((shortcut) => (
            <button key={shortcut.page} className="shortcut-card" type="button" onClick={() => setActivePage(shortcut.page)}>
              <span>{shortcut.icon}</span>
              <strong>{shortcut.title}</strong>
              <p>{shortcut.text}</p>
            </button>
          ))}
      </section>
      </>}
    </>
  );
}

function BoardFilters({
  year,
  month,
  setYear,
  setMonth,
}: {
  year: number;
  month: number | "all";
  setYear: (value: number) => void;
  setMonth: (value: number | "all") => void;
}) {
  return (
    <div className="filters-bar">
      <label>
        Ano
        <input type="number" value={year} onChange={(event) => setYear(Number(event.target.value))} />
      </label>
      <label>
        Mês
        <select
          value={month}
          onChange={(event) => setMonth(event.target.value === "all" ? "all" : Number(event.target.value))}
        >
          <option value="all">Todos</option>
          {months.map((name, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function checkEdit<T extends { id: string }>(original: T | null, records: T[]) {
  if (editStillCurrent(original, records)) return true;
  window.alert("Este registro foi alterado ou removido. Copie o que deseja manter, cancele a edição e confira a versão atual antes de salvar.");
  return false;
}

function VacationPage({
  boards,
  setBoards,
  editable,
}: {
  boards: MonthlyBoard<VacationEntry>[];
  setBoards: (value: MonthlyBoard<VacationEntry>[] | ((current: MonthlyBoard<VacationEntry>[]) => MonthlyBoard<VacationEntry>[])) => Promise<boolean>;
  editable: boolean;
}) {
  const [year, setYear] = useState(getCurrentYear());
  const [month, setMonth] = useState<number | "all">("all");
  const [boardForm, setBoardForm] = useState({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
  const [selectedBoardId, setSelectedBoardId] = useState(boards[0]?.id ?? "");
  const [vacationForm, setVacationForm] = useState<VacationForm>(emptyVacationForm);
  const [editingEntry, setEditingEntry] = useState<VacationEntry | null>(null);
  const [editingBoard, setEditingBoard] = useState<MonthlyBoard<VacationEntry> | null>(null);
  const editingEntryId = editingEntry?.id;
  const editingBoardId = editingBoard?.id;

  const filteredBoards = sortBoards(boards).filter((board) => board.year === year && (month === "all" || board.month === month));
  const selectedBoard = boards.find((board) => board.id === selectedBoardId) ?? boards[0];

  async function saveBoard(event: FormEvent) {
    event.preventDefault();
    const title = boardForm.title.trim() || `${months[boardForm.month]} ${boardForm.year}`;
    if (!checkEdit(editingBoard, boards)) return;
    if (boards.some(board => board.id !== editingBoardId && board.month === boardForm.month && board.year === boardForm.year)) {
      window.alert("Já existe um quadro para este mês e ano.");
      return;
    }
    if (editingBoardId) {
      if (!await setBoards((current) =>
        current.map((board) =>
          board.id === editingBoardId
            ? { ...board, year: boardForm.year, month: boardForm.month, title, notes: boardForm.notes }
            : board,
        ),
      )) return;
      setEditingBoard(null);
    } else {
      const id = makeId("vac-board");
      if (!await setBoards((current) => [...current, { id, year: boardForm.year, month: boardForm.month, title, notes: boardForm.notes, entries: [] }])) return;
      if (!editingEntry) setSelectedBoardId(id);
    }
    setYear(boardForm.year);
    setMonth(boardForm.month);
    setBoardForm({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
  }

  async function deleteBoard(id: string) {
    if (!window.confirm("Excluir este mês e todos os registros de férias?")) return;
    if (!await setBoards((current) => current.filter((board) => board.id !== id))) return;
    if (selectedBoardId === id) setSelectedBoardId("");
  }

  async function saveVacationEntry(event: FormEvent) {
    event.preventDefault();
    if (!selectedBoard) {
      window.alert("Crie ou selecione um mês antes de salvar.");
      return;
    }
    if (!checkEdit(editingEntry, selectedBoard.entries)) return;
    const payload: VacationEntry = {
      id: editingEntryId ?? makeId("vac-entry"),
      ...vacationForm,
      person: vacationForm.person.trim(),
      sector: vacationForm.sector.trim(),
      notes: vacationForm.notes.trim(),
    };
    if (!payload.person || !payload.startDate || !payload.endDate || !payload.returnDate) return;
    if (payload.endDate < payload.startDate || payload.returnDate <= payload.endDate) {
      window.alert("Confira as datas. O fim das férias deve ser igual ou posterior ao início, e o retorno deve ser depois do último dia de férias.");
      return;
    }
    if (!await setBoards((current) =>
      current.map((board) => {
        if (board.id !== selectedBoard.id) return board;
        const entries = editingEntryId
          ? board.entries.map((entry) => (entry.id === editingEntryId ? payload : entry))
          : [...board.entries, payload];
        return { ...board, entries };
      }),
    )) return;
    setVacationForm(emptyVacationForm);
    setEditingEntry(null);
  }

  function editEntry(boardId: string, entry: VacationEntry) {
    setSelectedBoardId(boardId);
    setVacationForm({
      person: entry.person,
      sector: entry.sector,
      startDate: entry.startDate,
      endDate: entry.endDate,
      returnDate: entry.returnDate,
      status: entry.status,
      notes: entry.notes,
    });
    setEditingEntry(entry);
  }

  function removeEntry(boardId: string, entryId: string) {
    if (!window.confirm("Excluir este registro de férias?")) return;
    void setBoards((current) =>
      current.map((board) => (board.id === boardId ? { ...board, entries: board.entries.filter((entry) => entry.id !== entryId) } : board)),
    );
  }

  return (
    <>
      <SectionHeader
        icon={<CalendarRange size={18} />}
        title={editable ? "Admin Férias" : "Férias Mensais"}
        subtitle="Controle mês a mês quem saiu, quando saiu e quando volta."
      />
      <BoardFilters year={year} month={month} setYear={setYear} setMonth={setMonth} />

      {editable && (
        <div className="admin-layout">
          <form className="form-panel" onSubmit={saveBoard}>
            <h2>{editingBoardId ? "Editar mês" : "Cadastrar mês"}</h2>
            <div className="form-grid">
              <label>
                Ano
                <input type="number" value={boardForm.year} onChange={(event) => setBoardForm({ ...boardForm, year: Number(event.target.value) })} />
              </label>
              <label>
                Mês
                <select value={boardForm.month} onChange={(event) => setBoardForm({ ...boardForm, month: Number(event.target.value) })}>
                  {months.map((name, index) => (
                    <option key={name} value={index}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Título do mês
              <input value={boardForm.title} onChange={(event) => setBoardForm({ ...boardForm, title: event.target.value })} placeholder="Ex: Férias de Agosto" />
            </label>
            <label>
              Observações
              <textarea value={boardForm.notes} onChange={(event) => setBoardForm({ ...boardForm, notes: event.target.value })} />
            </label>
            <div className="form-actions">
              <button className="primary-button" type="submit">
                <Save size={17} /> Salvar mês
              </button>
              {editingBoardId && (
                <button className="ghost-button" type="button" onClick={() => {
                  setEditingBoard(null);
                  setBoardForm({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
                }}>
                  <X size={17} /> Cancelar
                </button>
              )}
            </div>
          </form>

          <form className="form-panel" onSubmit={saveVacationEntry}>
            <h2>{editingEntryId ? "Editar linha" : "Adicionar pessoa"}</h2>
            <label>
              Mês de referência
              <select disabled={!!editingEntry} value={selectedBoard?.id ?? ""} onChange={(event) => setSelectedBoardId(event.target.value)}>
                {sortBoards(boards).map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.title} · {months[board.month]}/{board.year}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-grid">
              <label>
                Nome
                <input value={vacationForm.person} onChange={(event) => setVacationForm({ ...vacationForm, person: event.target.value })} required />
              </label>
              <label>
                Setor
                <input value={vacationForm.sector} onChange={(event) => setVacationForm({ ...vacationForm, sector: event.target.value })} />
              </label>
            </div>
            <div className="form-grid three">
              <label>
                Saiu
                <input type="date" value={vacationForm.startDate} onChange={(event) => setVacationForm({ ...vacationForm, startDate: event.target.value })} required />
              </label>
              <label>
                Até
                <input type="date" value={vacationForm.endDate} onChange={(event) => setVacationForm({ ...vacationForm, endDate: event.target.value })} required />
              </label>
              <label>
                Volta
                <input type="date" value={vacationForm.returnDate} onChange={(event) => setVacationForm({ ...vacationForm, returnDate: event.target.value })} required />
              </label>
            </div>
            <label>
              Status
              <select value={vacationForm.status} onChange={(event) => setVacationForm({ ...vacationForm, status: event.target.value as VacationEntry["status"] })}>
                <option>Programado</option>
                <option>Em férias</option>
                <option>Retornou</option>
              </select>
            </label>
            <label>
              Observação
              <textarea value={vacationForm.notes} onChange={(event) => setVacationForm({ ...vacationForm, notes: event.target.value })} />
            </label>
            <div className="form-actions">
              <button className="primary-button" type="submit">
                <Plus size={17} /> {editingEntryId ? "Salvar alteração" : "Adicionar"}
              </button>
              {editingEntryId && (
                <button
                  className="ghost-button"
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setVacationForm(emptyVacationForm);
                  }}
                >
                  <X size={17} /> Cancelar
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      <div className="board-grid">
        {filteredBoards.length === 0 && <EmptyState text="Não há registros para o período selecionado." />}
        {filteredBoards.map((board) => (
          <section className="month-board" key={board.id}>
            <div className="month-board-header">
              <div>
                <span>{months[board.month]} · {board.year}</span>
                <h2>{board.title}</h2>
                {board.notes && <p>{board.notes}</p>}
              </div>
              {editable && (
                <div className="icon-actions">
                  <button
                    type="button"
                    title="Editar mês"
                    onClick={() => {
                      setEditingBoard(board);
                      setBoardForm({ year: board.year, month: board.month, title: board.title, notes: board.notes });
                    }}
                  >
                    <Pencil size={16} />
                  </button>
                  <button type="button" title="Excluir mês" onClick={() => deleteBoard(board.id)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Nome</th>
                    <th scope="col">Setor</th>
                    <th scope="col">Período</th>
                    <th scope="col">Retorno</th>
                    <th scope="col">Status</th>
                    {editable && <th scope="col">Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {board.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="Nome">
                        <strong>{entry.person}</strong>
                        {entry.notes && <small>{entry.notes}</small>}
                      </td>
                      <td data-label="Setor">{entry.sector || "-"}</td>
                      <td data-label="Período">{formatDate(entry.startDate)} até {formatDate(entry.endDate)}</td>
                      <td data-label="Retorno">{formatDate(entry.returnDate)}</td>
                      <td data-label="Status">
                        <span className={`status-pill ${entry.status === "Em férias" ? "red" : entry.status === "Retornou" ? "green" : ""}`}>{entry.status}</span>
                      </td>
                      {editable && (
                        <td data-label="Ações">
                          <div className="icon-actions">
                            <button type="button" onClick={() => editEntry(board.id, entry)} title="Editar">
                              <Pencil size={15} />
                            </button>
                            <button type="button" onClick={() => removeEntry(board.id, entry.id)} title="Excluir">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                  {board.entries.length === 0 && (
                    <tr>
                      <td colSpan={editable ? 6 : 5}>Nenhuma pessoa cadastrada neste mês.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function BirthdayPage({
  boards,
  setBoards,
  editable,
}: {
  boards: MonthlyBoard<BirthdayEntry>[];
  setBoards: (value: MonthlyBoard<BirthdayEntry>[] | ((current: MonthlyBoard<BirthdayEntry>[]) => MonthlyBoard<BirthdayEntry>[])) => Promise<boolean>;
  editable: boolean;
}) {
  const [year, setYear] = useState(getCurrentYear());
  const [month, setMonth] = useState<number | "all">("all");
  const [boardForm, setBoardForm] = useState({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
  const [selectedBoardId, setSelectedBoardId] = useState(boards[0]?.id ?? "");
  const [birthdayForm, setBirthdayForm] = useState<BirthdayForm>(emptyBirthdayForm);
  const [editingEntry, setEditingEntry] = useState<BirthdayEntry | null>(null);
  const [editingBoard, setEditingBoard] = useState<MonthlyBoard<BirthdayEntry> | null>(null);
  const editingEntryId = editingEntry?.id;
  const editingBoardId = editingBoard?.id;

  const filteredBoards = sortBoards(boards).filter((board) => board.year === year && (month === "all" || board.month === month));
  const selectedBoard = boards.find((board) => board.id === selectedBoardId) ?? boards[0];

  async function saveBoard(event: FormEvent) {
    event.preventDefault();
    const title = boardForm.title.trim() || `Aniversariantes de ${months[boardForm.month]}`;
    if (!checkEdit(editingBoard, boards)) return;
    if (boards.some(board => board.id !== editingBoardId && board.month === boardForm.month && board.year === boardForm.year)) {
      window.alert("Já existe um quadro para este mês e ano.");
      return;
    }
    if (editingBoardId) {
      if (!await setBoards((current) =>
        current.map((board) =>
          board.id === editingBoardId ? { ...board, year: boardForm.year, month: boardForm.month, title, notes: boardForm.notes } : board,
        ),
      )) return;
      setEditingBoard(null);
    } else {
      const id = makeId("birth-board");
      if (!await setBoards((current) => [...current, { id, year: boardForm.year, month: boardForm.month, title, notes: boardForm.notes, entries: [] }])) return;
      if (!editingEntry) setSelectedBoardId(id);
    }
    setYear(boardForm.year);
    setMonth(boardForm.month);
    setBoardForm({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
  }

  async function saveBirthdayEntry(event: FormEvent) {
    event.preventDefault();
    if (!selectedBoard) {
      window.alert("Crie ou selecione um mês antes de salvar.");
      return;
    }
    if (!checkEdit(editingEntry, selectedBoard.entries)) return;
    const payload: BirthdayEntry = {
      id: editingEntryId ?? makeId("birth-entry"),
      ...birthdayForm,
      person: birthdayForm.person.trim(),
      sector: birthdayForm.sector.trim(),
      message: birthdayForm.message.trim(),
    };
    if (!payload.person || !payload.birthday) return;
    if (!await setBoards((current) =>
      current.map((board) => {
        if (board.id !== selectedBoard.id) return board;
        const entries = editingEntryId
          ? board.entries.map((entry) => (entry.id === editingEntryId ? payload : entry))
          : [...board.entries, payload];
        return { ...board, entries };
      }),
    )) return;
    setBirthdayForm(emptyBirthdayForm);
    setEditingEntry(null);
  }

  function editEntry(boardId: string, entry: BirthdayEntry) {
    setSelectedBoardId(boardId);
    setBirthdayForm({ person: entry.person, sector: entry.sector, birthday: entry.birthday, message: entry.message });
    setEditingEntry(entry);
  }

  return (
    <>
      <SectionHeader
        icon={<Cake size={18} />}
        title={editable ? "Admin Aniversariantes" : "Aniversariantes Mensais"}
        subtitle="Confira os aniversariantes e as mensagens de cada mês."
      />
      <BoardFilters year={year} month={month} setYear={setYear} setMonth={setMonth} />

      {editable && (
        <div className="admin-layout">
          <form className="form-panel" onSubmit={saveBoard}>
            <h2>{editingBoardId ? "Editar mês" : "Cadastrar mês"}</h2>
            <div className="form-grid">
              <label>
                Ano
                <input type="number" value={boardForm.year} onChange={(event) => setBoardForm({ ...boardForm, year: Number(event.target.value) })} />
              </label>
              <label>
                Mês
                <select value={boardForm.month} onChange={(event) => setBoardForm({ ...boardForm, month: Number(event.target.value) })}>
                  {months.map((name, index) => (
                    <option key={name} value={index}>{name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Título
              <input value={boardForm.title} onChange={(event) => setBoardForm({ ...boardForm, title: event.target.value })} />
            </label>
            <label>
              Observações
              <textarea value={boardForm.notes} onChange={(event) => setBoardForm({ ...boardForm, notes: event.target.value })} />
            </label>
            <div className="form-actions">
              <button className="primary-button" type="submit">
                <Save size={17} /> Salvar mês
              </button>
              {editingBoardId && (
                <button className="ghost-button" type="button" onClick={() => {
                  setEditingBoard(null);
                  setBoardForm({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
                }}>
                  <X size={17} /> Cancelar
                </button>
              )}
            </div>
          </form>

          <form className="form-panel" onSubmit={saveBirthdayEntry}>
            <h2>{editingEntryId ? "Editar aniversariante" : "Adicionar aniversariante"}</h2>
            <label>
              Mês de referência
              <select disabled={!!editingEntry} value={selectedBoard?.id ?? ""} onChange={(event) => setSelectedBoardId(event.target.value)}>
                {sortBoards(boards).map((board) => (
                  <option key={board.id} value={board.id}>{board.title} · {months[board.month]}/{board.year}</option>
                ))}
              </select>
            </label>
            <div className="form-grid">
              <label>
                Nome
                <input value={birthdayForm.person} onChange={(event) => setBirthdayForm({ ...birthdayForm, person: event.target.value })} required />
              </label>
              <label>
                Setor
                <input value={birthdayForm.sector} onChange={(event) => setBirthdayForm({ ...birthdayForm, sector: event.target.value })} />
              </label>
            </div>
            <label>
              Data
              <input type="date" value={birthdayForm.birthday} onChange={(event) => setBirthdayForm({ ...birthdayForm, birthday: event.target.value })} required />
            </label>
            <label>
              Mensagem
              <textarea value={birthdayForm.message} onChange={(event) => setBirthdayForm({ ...birthdayForm, message: event.target.value })} />
            </label>
            <div className="form-actions">
              <button className="primary-button" type="submit">
                <Plus size={17} /> {editingEntryId ? "Salvar alteração" : "Adicionar"}
              </button>
              {editingEntryId && (
                <button
                  className="ghost-button"
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setBirthdayForm(emptyBirthdayForm);
                  }}
                >
                  <X size={17} /> Cancelar
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      <div className="board-grid">
        {filteredBoards.length === 0 && <EmptyState text="Não há aniversariantes no período selecionado." />}
        {filteredBoards.map((board) => (
          <section className="month-board birthday-board" key={board.id}>
            <div className="month-board-header">
              <div>
                <span>{months[board.month]} · {board.year}</span>
                <h2>{board.title}</h2>
                {board.notes && <p>{board.notes}</p>}
              </div>
              {editable && (
                <div className="icon-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBoard(board);
                      setBoardForm({ year: board.year, month: board.month, title: board.title, notes: board.notes });
                    }}
                    title="Editar mês"
                  >
                    <Pencil size={16} />
                  </button>
                  <button type="button" onClick={() => window.confirm("Excluir este mês e todos os aniversários?") && void setBoards((current) => current.filter((item) => item.id !== board.id))} title="Excluir mês">
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>
            <div className="birthday-list">
              {board.entries
                .slice()
                .sort((a, b) => a.birthday.localeCompare(b.birthday))
                .map((entry) => (
                  <article className="birthday-item" key={entry.id}>
                    <div className="date-badge">
                      <strong>{new Date(`${entry.birthday}T12:00:00`).getDate()}</strong>
                      <span>{months[new Date(`${entry.birthday}T12:00:00`).getMonth()].slice(0, 3)}</span>
                    </div>
                    <div>
                      <h3>{entry.person}</h3>
                      <p>{entry.sector || "Setor não informado"}</p>
                      {entry.message && <small>{entry.message}</small>}
                    </div>
                    {editable && (
                      <div className="icon-actions">
                        <button type="button" onClick={() => editEntry(board.id, entry)} title="Editar">
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            window.confirm("Excluir este aniversário?") && void setBoards((current) =>
                              current.map((item) => (item.id === board.id ? { ...item, entries: item.entries.filter((row) => row.id !== entry.id) } : item)),
                            )
                          }
                          title="Excluir"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              {board.entries.length === 0 && <EmptyState text="Nenhum aniversariante cadastrado neste mês." />}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function MenuPage({
  menus,
  setMenus,
  editable,
}: {
  menus: MenuMonth[];
  setMenus: (value: MenuMonth[] | ((current: MenuMonth[]) => MenuMonth[])) => Promise<boolean>;
  editable: boolean;
}) {
  const [year, setYear] = useState(getCurrentYear());
  const [month, setMonth] = useState<number | "all">("all");
  const [monthForm, setMonthForm] = useState({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
  const [selectedMonthId, setSelectedMonthId] = useState(menus[0]?.id ?? "");
  const [dayForm, setDayForm] = useState<MenuDayForm>(emptyMenuDayForm);
  const [editingDay, setEditingDay] = useState<MenuDay | null>(null);
  const editingDayId = editingDay?.id;
  const [pending, setPending] = useState<ParsedPdfMenu | null>(null);
  const [reading, setReading] = useState(false);
  const [pdfStatus, setPdfStatus] = useState("");
  const [pdfText, setPdfText] = useState("");

  const filteredMenus = [...menus].sort((a, b) => b.year - a.year || b.month - a.month).filter((board) => board.year === year && (month === "all" || board.month === month));
  const selectedMenu = menus.find((board) => board.id === selectedMonthId) ?? menus[0];

  async function saveMonth(event: FormEvent) {
    event.preventDefault();
    if (editingDay) {
      window.alert("Salve ou cancele a edição do dia antes de trocar o mês.");
      return;
    }
    const actual = menus.find(m => m.year === monthForm.year && m.month === monthForm.month);
    if (actual) {
      setSelectedMonthId(actual.id);
      setYear(actual.year);
      setMonth(actual.month);
      window.alert("Este mês já existe. Selecionei o cadastro atual.");
      return;
    }
    const id = makeId("menu-month");
    if (!await setMenus((current) => [
      ...current,
      {
        id,
        year: monthForm.year,
        month: monthForm.month,
        title: monthForm.title.trim() || `Cardápio ${months[monthForm.month]} ${monthForm.year}`,
        notes: monthForm.notes,
        days: [],
      },
    ])) return;
    setSelectedMonthId(id);
    setYear(monthForm.year);
    setMonth(monthForm.month);
    setMonthForm({ year: getCurrentYear(), month: storeDate().month, title: "", notes: "" });
  }

  async function saveDay(event: FormEvent) {
    event.preventDefault();
    if (!selectedMenu || !dayForm.date) {
      window.alert("Selecione o mês do cardápio e informe a data.");
      return;
    }
    if (!checkEdit(editingDay, selectedMenu.days)) return;
    if (!dayForm.date.startsWith(`${selectedMenu.year}-${String(selectedMenu.month + 1).padStart(2, "0")}-`)) {
      window.alert("A data deve pertencer ao mês selecionado.");
      return;
    }
    if (selectedMenu.days.some(day => day.id !== editingDayId && day.date === dayForm.date)) {
      window.alert("Esta data já possui um cardápio. Edite o registro existente.");
      return;
    }
    const payload: MenuDay = {
      id: editingDayId ?? makeId("menu-day"),
      date: dayForm.date,
      title: dayForm.title.trim() || new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(new Date(`${dayForm.date}T12:00:00`)),
      items: dayForm.itemsText
        .split("\n")
        .map(formatMenuItemCase)
        .filter(Boolean),
      notes: dayForm.notes.trim(),
      source: "manual",
    };
    if (!await setMenus((current) =>
      current.map((board) => {
        if (board.id !== selectedMenu.id) return board;
        const days = editingDayId ? board.days.map((day) => (day.id === editingDayId ? payload : day)) : [...board.days, payload];
        return { ...board, days };
      }),
    )) return;
    setDayForm(emptyMenuDayForm);
    setEditingDay(null);
  }

  async function importPdf(file: File | undefined) {
    if (!file || reading) return;
    setReading(true);
    setPending(null);
    setPdfText("");
    setPdfStatus("Lendo o PDF…");
    try {
      const result = await readMenuPdf(file, selectedMenu?.year ?? monthForm.year, selectedMenu?.month ?? monthForm.month);
      setPdfText(result.parsed?.preview ?? result.preview);
      setPending(result.parsed);
      setPdfStatus(result.parsed ? "" : "Nenhuma data com itens foi reconhecida. Confira se o PDF contém texto selecionável.");
    } catch (error) {
      setPdfStatus(error instanceof Error && error.message.includes("20 MB") ? error.message : "Não foi possível ler o PDF. Confira o arquivo e tente novamente.");
    } finally {
      setReading(false);
    }
  }

  const target = pending && menus.find(m => m.year === pending.year && m.month === pending.month);
  const incoming = useMemo(() => pending?.days.map((day): MenuDay => ({
    id: "pdf-menu-" + day.date, date: day.date, title: day.title,
    items: day.items.slice(0, PDF_MENU_ITEMS_PER_DAY), notes: "", source: "pdf",
  })) ?? [], [pending]);
  const plan = mergeDays(target?.days ?? [], incoming);

  async function confirmImport() {
    if (!pending || !plan.imported) return;
    if (editingDay || dayForm.date || dayForm.title || dayForm.itemsText || dayForm.notes) {
      if (!window.confirm("A importação vai limpar o formulário de edição do dia. Continuar?")) return;
    }
    const { year, month } = pending;
    const id = target?.id ?? makeId("menu-month");
    const updated = target
      ? menus.map(board => board.id === id ? { ...board, days: plan.days } : board)
      : [...menus, { id, year, month, title: `Cardápio ${months[month]} ${year}`, notes: "", days: plan.days }];
    if (!await setMenus(updated)) return;
    setSelectedMonthId(id);
    setYear(year);
    setMonth(month);
    setEditingDay(null);
    setDayForm(emptyMenuDayForm);
    setPdfStatus(`${plan.imported} dia(s) salvo(s) em ${months[month]}/${year}. ${plan.skipped} dia(s) preservado(s) por edição manual ou dados mais completos.`);
    setPending(null);
    setPdfText("");
  }

  return (
    <>
      <SectionHeader
        icon={<Utensils size={18} />}
        title={editable ? "Admin Cardápio" : "Cardápio"}
        subtitle="Cardápio diário por mês e ano, com importação automática de PDF."
      />
      <div className="notice">
        O cardápio pode sofrer alterações sem aviso prévio conforme ajustes do refeitório.
      </div>
      <BoardFilters year={year} month={month} setYear={setYear} setMonth={setMonth} />

      {editable && (
        <div className="admin-layout">
          <form className="form-panel" onSubmit={saveMonth}>
            <h2>Criar mês de cardápio</h2>
            <div className="form-grid">
              <label>
                Ano
                <input type="number" value={monthForm.year} onChange={(event) => setMonthForm({ ...monthForm, year: Number(event.target.value) })} />
              </label>
              <label>
                Mês
                <select value={monthForm.month} onChange={(event) => setMonthForm({ ...monthForm, month: Number(event.target.value) })}>
                  {months.map((name, index) => (
                    <option key={name} value={index}>{name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Título
              <input value={monthForm.title} onChange={(event) => setMonthForm({ ...monthForm, title: event.target.value })} />
            </label>
            <label>
              Observações
              <textarea value={monthForm.notes} onChange={(event) => setMonthForm({ ...monthForm, notes: event.target.value })} />
            </label>
            <button className="primary-button" type="submit">
              <Plus size={17} /> Criar mês
            </button>
          </form>

          <form className="form-panel" onSubmit={saveDay}>
            <h2>{editingDayId ? "Editar dia" : "Adicionar dia"}</h2>
            <label>
              Mês
              <select disabled={!!editingDay} value={selectedMenu?.id ?? ""} onChange={(event) => setSelectedMonthId(event.target.value)}>
                {[...menus].sort((a, b) => b.year - a.year || b.month - a.month).map((board) => (
                  <option key={board.id} value={board.id}>{board.title} · {months[board.month]}/{board.year}</option>
                ))}
              </select>
            </label>
            <div className="form-grid">
              <label>
                Data
                <input type="date" value={dayForm.date} onChange={(event) => setDayForm({ ...dayForm, date: event.target.value })} required />
              </label>
              <label>
                Título
                <input value={dayForm.title} onChange={(event) => setDayForm({ ...dayForm, title: event.target.value })} placeholder="Ex: Segunda-feira" />
              </label>
            </div>
            <label>
              Itens do cardápio
              <textarea value={dayForm.itemsText} onChange={(event) => setDayForm({ ...dayForm, itemsText: event.target.value })} placeholder={"Um item por linha\nArroz e feijão\nFrango assado"} />
            </label>
            <label>
              Observações
              <textarea value={dayForm.notes} onChange={(event) => setDayForm({ ...dayForm, notes: event.target.value })} />
            </label>
            <div className="form-actions">
              <button className="primary-button" type="submit">
                <Save size={17} /> Salvar dia
              </button>
              {editingDayId && (
                <button
                  className="ghost-button"
                  type="button"
                  onClick={() => {
                    setEditingDay(null);
                    setDayForm(emptyMenuDayForm);
                  }}
                >
                  <X size={17} /> Cancelar
                </button>
              )}
            </div>
          </form>

          <div className="form-panel">
            <h2>Importar cardápio em PDF</h2>
            <p className="muted">Revise as datas antes de salvar. Dias fora do PDF e alterações manuais serão mantidos.</p>
            <label className="file-input">
              <Upload size={18} />
              Escolher PDF
              <input
                type="file"
                accept="application/pdf" disabled={reading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void importPdf(file);
                }}
              />
            </label>
            {pending && (
              <>
                <strong>{months[pending.month]} de {pending.year}</strong>
                <p role="status">{plan.imported - plan.replaced} novo(s) · {plan.replaced} atualização(ões) · {plan.skipped} preservado(s)</p>
                <div className="pdf-review">
                  {pending.days.map(d => (
                    <details key={d.date}>
                      <summary>{formatDate(d.date)} · {d.items.length} itens{d.items.length > PDF_MENU_ITEMS_PER_DAY ? " (serão usados os 9 primeiros)" : d.items.length < PDF_MENU_ITEMS_PER_DAY ? " (revisar)" : ""}</summary>
                      <p>{d.items.join(" · ")}</p>
                    </details>
                  ))}
                </div>
                <div className="form-actions">
                  <button type="button" disabled={!plan.imported} className="primary-button" onClick={confirmImport}>Confirmar importação</button>
                  <button type="button" className="ghost-button" onClick={() => { setPending(null); setPdfText(""); }}>Cancelar</button>
                </div>
              </>
            )}
            {pdfStatus && <div role="status" className="notice">{pdfStatus}</div>}
            {pdfText && (
              <details>
                <summary>Texto extraído</summary>
                <pre>{pdfText}</pre>
              </details>
            )}
          </div>
        </div>
      )}

      <div className="board-grid menu-grid">
        {filteredMenus.length === 0 && <EmptyState text="Nenhum mês de cardápio encontrado." />}
        {filteredMenus.map((board) => (
          <section className="month-board" key={board.id}>
            <div className="month-board-header">
              <div>
                <span>{months[board.month]} · {board.year}</span>
                <h2>{board.title}</h2>
                {board.notes && <p>{board.notes}</p>}
              </div>
              {editable && (
                <div className="icon-actions">
                  <button type="button" onClick={() => window.confirm("Excluir este mês e todos os cardápios?") && void setMenus((current) => current.filter((item) => item.id !== board.id))} title="Excluir mês">
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>
            <div className="menu-days">
              {[...board.days]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((day) => (
                  <article className="menu-day" key={day.id}>
                    <header>
                      <div>
                        <strong>{formatDate(day.date)}</strong>
                        <span>{day.title}</span>
                      </div>
                      <span className={`status-pill ${day.source === "pdf" ? "yellow" : ""}`}>{day.source === "pdf" ? "PDF" : "Manual"}</span>
                    </header>
                    <ul>
                      {day.items.map((item, index) => (
                        <li key={`${day.id}-${index}`}>{item}</li>
                      ))}
                    </ul>
                    {day.notes && <p>{day.notes}</p>}
                    {editable && (
                      <div className="icon-actions">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMonthId(board.id);
                            setEditingDay(day);
                            setDayForm({ date: day.date, title: day.title, itemsText: day.items.join("\n"), notes: day.notes });
                          }}
                          title="Editar dia"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            window.confirm("Excluir este dia do cardápio?") && void setMenus((current) =>
                              current.map((item) => (item.id === board.id ? { ...item, days: item.days.filter((row) => row.id !== day.id) } : item)),
                            )
                          }
                          title="Excluir dia"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              {board.days.length === 0 && <EmptyState text="Nenhum dia lançado neste mês." />}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

type NotesProps = {
  note: string;
  draft: NoteDraft | null;
  setDraft: (value: NoteDraft | null) => void;
  onSave: (value: string) => Promise<boolean>;
};

function CartazistaNotes({ note, draft, setDraft, onSave }: NotesProps) {
  const [saved, setSaved] = useState(false);
  const conflict = draft !== null && draft.original !== note && draft.text !== note;
  async function save(next: string) {
    if (conflict && !window.confirm("Esta conta recebeu uma alteração. Substituir o texto do servidor pelo seu?")) return;
    if (await onSave(next)) {
      setDraft(null);
      setSaved(true);
    }
  }

  return (
    <section className="form-panel cartazista-notes">
      <h2>Anotações da conta</h2>
      <p className="muted">Quem usa este mesmo login também vê estas anotações.</p>
      <textarea
        value={draft?.text ?? note} maxLength={30000} aria-label="Anotações da conta"
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text === note ? null : { original: draft?.original ?? note, text });
          setSaved(false);
        }}
        placeholder="Digite suas anotações do dia..."
      />
      {draft && !conflict && <span className="muted" role="status">Rascunho nesta aba. Salve para sincronizar com a conta.</span>}
      {conflict && <div className="notice" role="alert">A conta foi atualizada em outro aparelho. <button type="button" className="ghost-button" onClick={() => { if (window.confirm("Descartar o rascunho desta aba e usar a versão salva?")) setDraft(null); }}>Usar texto do servidor</button></div>}
      <div className="form-actions">
        <button className="primary-button" type="button" disabled={draft === null} onClick={() => void save(draft?.text ?? note)}>
          <Save size={17} /> Salvar anotações
        </button>
        <button className="ghost-button" type="button" onClick={() => {
          if (window.confirm("Limpar a anotação desta conta em todos os dispositivos?")) void save("");
        }}>
          <Trash2 size={17} /> Limpar
        </button>
        {saved && <span className="saved-note" role="status">Salvo no portal.</span>}
      </div>
    </section>
  );
}

function CartazistaPage({
  setActivePage, notes, uid, tab, setTab,
}: {
  setActivePage: (page: PageKey) => void;
  notes: NotesProps;
  uid: string;
  tab: CartazistaTab;
  setTab: (value: CartazistaTab) => void;
}) {

  return (
    <>
      <SectionHeader
        icon={<Palette size={18} />}
        title="Portal do Cartazista"
        subtitle="Crie pedidos, organize suas tarefas e acesse as ferramentas do dia a dia."
      />
      <div className="segmented cartazista-tabs">
        <button aria-pressed={tab === "tools"} className={tab === "tools" ? "active" : ""} type="button" onClick={() => setTab("tools")}>Ferramentas</button>
        <button aria-pressed={tab === "orders"} className={tab === "orders" ? "active" : ""} type="button" onClick={() => setTab("orders")}>Pedido de Cartaz</button>
        <button aria-pressed={tab === "notes"} className={tab === "notes" ? "active" : ""} type="button" onClick={() => setTab("notes")}>Anotações</button>
      </div>

      {tab === "tools" && (
        <section className="cartazista-tools-grid">
          <button className="cartazista-tool" type="button" onClick={() => setTab("orders")}>
            <ClipboardList size={23} />
            <strong>Pedido de Cartaz</strong>
            <span>Montar lista e gerar PDF.</span>
          </button>
          <button className="cartazista-tool" type="button" onClick={() => setActivePage("calculators")}>
            <Calculator size={23} />
            <strong>Calculadora de Ponto</strong>
            <span>Jornadas 7h20, 8h, 8h24 e 8h48.</span>
          </button>
          <button className="cartazista-tool" type="button" onClick={() => setTab("notes")}>
            <NotebookPen size={23} />
            <strong>Bloco de Anotações</strong>
            <span>Anotações salvas no portal.</span>
          </button>
          {cartazistaExternalTools.filter(tool => tool.id === "smarket" || tool.id === "adobe").map((tool) => (
            <a className="cartazista-tool" href={tool.href} key={tool.title} target="_blank" rel="noreferrer">
              {tool.renderIcon(21)}
              <strong>{tool.title}</strong>
              <span>Abrir sistema oficial.</span>
            </a>
          ))}
        </section>
      )}
      {tab === "orders" && <PosterOrderTool key={uid} uid={uid} />}
      {tab === "notes" && <CartazistaNotes {...notes} />}

      <a className="source-reference" href="https://github.com/vinivp/Portal-do-Cartazista" target="_blank" rel="noreferrer">
        <ExternalLink size={15} /> Projeto original Portal do Cartazista
      </a>
    </>
  );
}

function CalculatorsPage() {
  const [targetMinutes, setTargetMinutes] = useState<ShiftMinutes>(528);
  const label = shiftOptions.find(option => option.minutes === targetMinutes)!.label;

  return (
    <>
      <SectionHeader
        icon={<Calculator size={18} />}
        title="Calculadoras de Ponto"
        subtitle="Calcule os horários da jornada, inclusive quando o turno passa da meia-noite."
      />
      <div className="segmented shift-options" role="group" aria-label="Jornada de trabalho">
        {shiftOptions.map(option => (
          <button key={option.minutes} aria-pressed={targetMinutes === option.minutes} className={targetMinutes === option.minutes ? "active" : ""} type="button" onClick={() => setTargetMinutes(option.minutes)}>
            {option.label}
          </button>
        ))}
      </div>
      <PointCalculator targetMinutes={targetMinutes} title={`Calculadora ${label}`} />
    </>
  );
}

function dayLabel(days: number) {
  return days === 0 ? "Mesmo dia" : days === 1 ? "Dia seguinte" : `+${days} dias`;
}

function PointCalculator({ targetMinutes, title }: { targetMinutes: ShiftMinutes; title: string }) {
  const [entry, setEntry] = useState("08:00");
  const [lunchOut, setLunchOut] = useState("12:00");
  const [lunchMinutes, setLunchMinutes] = useState(70);

  const result = calculateShift(entry, lunchOut, lunchMinutes, targetMinutes);

  return (
    <section className="calculator-panel">
      <form className="form-panel" onSubmit={event => event.preventDefault()}>
        <h2>{title}</h2>
        <div className="form-grid three">
          <label>
            Entrada
            <input type="time" value={entry} onChange={(event) => setEntry(event.target.value)} />
          </label>
          <label>
            Saída para o intervalo
            <input type="time" value={lunchOut} onChange={(event) => setLunchOut(event.target.value)} />
          </label>
          <label>
            Duração do intervalo
            <select value={lunchMinutes} onChange={(event) => setLunchMinutes(Number(event.target.value))}>
              <option value={60}>1h00</option>
              <option value={70}>1h10</option>
              <option value={80}>1h20</option>
              <option value={90}>1h30</option>
            </select>
          </label>
        </div>
      </form>
      <div className="result-panel" aria-live="polite">
        {result?.kind === "error" ? (
          <div className="danger-box">
            <AlertTriangle size={20} />
            {result.message}
          </div>
        ) : result?.kind === "ok" ? (
          <>
            <div className="success-box">
              <CheckCircle2 size={20} /> Horários calculados com 11 horas de descanso entre turnos
            </div>
            <div className="result-grid">
              <StatCard icon={<Clock />} label="retorno do intervalo" value={result.lunchReturn.time} detail={dayLabel(result.lunchReturn.days)} tone="green" />
              <StatCard icon={<Clock />} label="saída do turno" value={result.finalOut.time} detail={dayLabel(result.finalOut.days)} tone="red" />
              <StatCard icon={<RotateCcw />} label="próximo turno estimado" value={result.nextAllowed.time} detail={dayLabel(result.nextAllowed.days)} tone="yellow" />
              <StatCard icon={<BriefcaseBusiness />} label="jornada calculada" value={result.worked} />
            </div>
          </>
        ) : (
          <EmptyState text="Preencha os horários para calcular." />
        )}
      </div>
    </section>
  );
}

function ApexPage() {
  return (
    <>
      <SectionHeader icon={<ExternalLink size={18} />} title="Apex" subtitle="Atalho do portal dos líderes para o sistema oficial." />
      <section className="external-panel">
        <img src="/imagem/Logo_Nome.png" alt="" />
        <div>
          <h2>Acessar Apex</h2>
          <p>O botão abre o endereço oficial em uma nova aba do navegador.</p>
        </div>
        <a className="primary-button" href="https://apex.savegnago.com.br/apex/f?p=107:login::::::" target="_blank" rel="noreferrer">
          <ExternalLink size={18} /> Abrir Apex
        </a>
      </section>
    </>
  );
}

function ScaleGeneratorPage() {
  return (
    <>
      <SectionHeader
        icon={<ClipboardList size={18} />}
        title="Escala 5x2"
        subtitle="Ferramenta para geração de escala mensal."
      />
      <section className="form-panel development-panel">
        <div className="notice">
          Esta página ainda está em desenvolvimento.
        </div>
        <h2>Gerador temporariamente indisponível</h2>
        <p className="muted">
          O gerador de escala 5x2 está sendo revisado para funcionar com as regras reais da escala de trabalho antes de ser liberado para uso.
        </p>
      </section>
    </>
  );
}

function AccessManagement(){
  const [accounts,setAccounts]=useState<AccessAccount[]>([]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [credential,setCredential]=useState<{email:string;password:string}|null>(null);
  const [selected,setSelected]=useState<AccessAccount|null>(null);
  const [newPassword,setNewPassword]=useState("");
  const [repeatPassword,setRepeatPassword]=useState("");
  const [current,setCurrent]=useState("");
  const [visible,setVisible]=useState(false);
  const [saved,setSaved]=useState("");
  useEffect(()=>{let alive=true;listAccessAccounts().then(result=>{if(alive)setAccounts(result);}).catch(err=>{if(alive)setError(err.message);});return()=>{alive=false;};},[]);
  function clearForm(){
    setSelected(null);setNewPassword("");setRepeatPassword("");setCurrent("");setVisible(false);
  }
  function open(account:AccessAccount){
    clearForm();setCredential(null);setError("");setSaved("");setSelected(account);
  }
  function generate(){
    const password=generatePassword();setNewPassword(password);setRepeatPassword(password);setVisible(true);
  }
  async function changePassword(event:FormEvent){
    event.preventDefault();
    if(!selected || busy)return;
    const password=newPassword.trim();
    if(!password){setError("Informe uma senha que não esteja vazia.");return;}
    if(password!==repeatPassword.trim()){setError("As senhas não coincidem.");return;}
    const own=selected.id==="u-desenvolvedor";
    if(own&&!current.trim()){setError("Informe a senha atual do desenvolvedor.");return;}
    const warning=password.length<recommendedPasswordLength?"A senha está curta e pode ser mais fácil de descobrir. ":"";
    if(!window.confirm(warning+(own?"Alterar sua senha? Guarde a nova senha. As outras sessões serão encerradas.":"Alterar a senha deste perfil? A senha e as sessões anteriores deixarão de funcionar.")))return;
    setBusy(true);setError("");setCredential(null);setSaved("");
    try{
      await setAccessPassword(selected,password,own?current:undefined);
      setCredential({email:selected.email,password});
      setSaved("Senha atualizada. Guarde-a antes de ocultar o aviso.");
      clearForm();
      setAccounts(await listAccessAccounts());
    }catch(err){setError(err instanceof Error?err.message:"Não foi possível atualizar o acesso.");}
    finally{setBusy(false);}
  }
  async function disable(account:AccessAccount){
    if(busy||!window.confirm("Desativar este acesso e encerrar as sessões?"))return;
    setBusy(true);setError("");setCredential(null);setSaved("");clearForm();
    try{await changeAccess(account.id,"disable");setAccounts(await listAccessAccounts());setSaved("Acesso desativado.");}
    catch(err){setError(err instanceof Error?err.message:"Não foi possível atualizar o acesso.");}
    finally{setBusy(false);}
  }
  return <section className="form-panel">
    <h2>Gerenciar acessos gerais</h2>
    <p className="muted">Somente o desenvolvedor pode alterar as senhas. As senhas salvas são protegidas e não podem ser recuperadas. Em caso de emergência, defina ou gere uma nova; os cadastros internos não concedem acesso.</p>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {saved&&<p role="status" className="success-box">{saved}</p>}
    {credential&&<div className="notice">
      <strong>Nova senha (exibida somente nesta confirmação)</strong>
      <p>{credential.email}</p>
      <input aria-label="Senha atualizada" readOnly value={credential.password} onFocus={event=>event.target.select()}/>
      <div className="form-actions">
        <button className="ghost-button" type="button" onClick={()=>void navigator.clipboard.writeText(credential.password).catch(()=>setError("Selecione e copie a senha manualmente."))}>Copiar senha</button>
        <button className="ghost-button" type="button" onClick={()=>setCredential(null)}>Ocultar</button>
      </div>
    </div>}
    <div className="table-wrap"><table><thead><tr><th>Perfil</th><th>Acesso</th><th>Ações</th></tr></thead>
      <tbody>{accounts.map(account=><tr key={account.id}>
        <td data-label="Perfil"><strong>{account.roleName}</strong><small>{account.email}</small></td>
        <td data-label="Acesso">{account.enabled?"Ativo":"Não configurado"}</td>
        <td data-label="Ações"><div className="form-actions">
          <button className="ghost-button" type="button" disabled={busy} onClick={()=>open(account)}>{account.enabled?"Alterar senha":"Criar acesso"}</button>
          {account.id!=="u-desenvolvedor"&&account.enabled&&<button className="ghost-button" type="button" disabled={busy} onClick={()=>void disable(account)}>Desativar</button>}
        </div></td>
      </tr>)}</tbody></table></div>
    {selected&&<form className="password-change-form" onSubmit={changePassword}>
      <h3>Alterar senha · {selected.roleName}</h3>
      <p className="muted">{selected.email}</p>
      {selected.id==="u-desenvolvedor"&&<label>Senha atual do desenvolvedor<input type="password" autoComplete="current-password" value={current} disabled={busy} required onChange={e=>setCurrent(e.target.value)} /></label>}
      <div className="form-grid">
        <label>Nova senha<input type={visible?"text":"password"} autoComplete="new-password" value={newPassword} disabled={busy} required onChange={e=>setNewPassword(e.target.value)} /></label>
        <label>Confirmar nova senha<input type={visible?"text":"password"} autoComplete="new-password" value={repeatPassword} disabled={busy} required onChange={e=>setRepeatPassword(e.target.value)} /></label>
      </div>
      {newPassword.trim()&&newPassword.trim().length<recommendedPasswordLength&&<small className="muted">Atenção: senhas curtas são mais fáceis de descobrir.</small>}
      <small className="muted">Não há limite fixo de caracteres. Recomendamos uma senha longa ou gerada automaticamente. A senha atual nunca é exibida.</small>
      <div className="form-actions">
        <button className="ghost-button" type="button" disabled={busy} onClick={()=>setVisible(v=>!v)}>{visible?"Ocultar senha":"Ver nova senha"}</button>
        <button className="ghost-button" type="button" disabled={busy} onClick={generate}>Gerar senha segura</button>
        <button className="primary-button" type="submit" disabled={busy}>{busy?"Salvando…":"Salvar nova senha"}</button>
        <button className="ghost-button" type="button" disabled={busy} onClick={clearForm}>Cancelar</button>
      </div>
    </form>}
  </section>;
}

function UsersAdminPage({
  owner,
  users,
  setUsers,
}: {
  owner: boolean;
  users: PortalUser[];
  setUsers: (value: PortalUser[] | ((current: PortalUser[]) => PortalUser[])) => Promise<boolean>;
}) {
  const [form, setForm] = useState<Omit<PortalUser, "id">>({
    name: "",
    email: "",
    roleName: "Colaborador",
    permission: "Usuário",
    sector: "",
    shift: "Tarde",
    loginEnabled: false,
  });
  const [editingUser, setEditingUser] = useState<PortalUser | null>(null);
  const editingId = editingUser?.id;
  const [query, setQuery] = useState("");

  const filteredUsers = users.filter((user) => `${user.name} ${user.email} ${user.sector}`.toLowerCase().includes(query.toLowerCase()));

  async function saveUser(event: FormEvent) {
    event.preventDefault();
    if (!form.name.trim() || !form.email.trim()) return;
    if (!checkEdit(editingUser, users)) return;
    if (form.loginEnabled || reservedProfile(form.email) || users.some(u => u.id !== editingId && u.email.toLowerCase() === form.email.trim().toLowerCase())) {
      window.alert("Este e-mail já está cadastrado ou pertence a uma conta geral.");
      return;
    }
    const entry = { ...form, name: form.name.trim(), email: form.email.trim().toLowerCase(), loginEnabled: false };
    if (editingId) {
      if (!await setUsers((current) => current.map((user) => (user.id === editingId ? { id: editingId, ...entry } : user)))) return;
      setEditingUser(null);
    } else {
      if (!await setUsers((current) => [...current, { id: makeId("user"), ...entry }])) return;
    }
    setForm({ name: "", email: "", roleName: "Colaborador", permission: "Usuário", sector: "", shift: "Tarde", loginEnabled: false });
  }

  return (
    <>
      <SectionHeader icon={<UserCog size={18} />} title="Admin Usuários" subtitle="Os acessos gerais são gerenciados no Cloudflare. Cadastros internos não concedem acesso ao portal." />
      {owner && <AccessManagement />}
      <div className="admin-layout">
        <form className="form-panel" onSubmit={saveUser}>
          <h2>{editingId ? "Editar usuário" : "Cadastrar colaborador"}</h2>
          <div className="form-grid">
            <label>
              Nome
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
            </label>
            <label>
              Email
              <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
            </label>
          </div>
          <div className="form-grid three">
            <label>
              Cargo
              <select value={form.roleName} onChange={(event) => setForm({ ...form, roleName: event.target.value as RoleName })}>
                <option>Desenvolvedor</option>
                <option>Gerência</option>
                <option>Lider</option>
                <option>Colaborador</option>
              </select>
            </label>
            <label>
              Permissão
              <select value={form.permission} onChange={(event) => setForm({ ...form, permission: event.target.value as Permission })}>
                <option>Admin</option>
                <option>Lider</option>
                <option>Usuário</option>
              </select>
            </label>
            <label>
              Turno
              <select value={form.shift} onChange={(event) => setForm({ ...form, shift: event.target.value as PortalUser["shift"] })}>
                <option>Manhã</option>
                <option>Tarde</option>
                <option>Noite</option>
              </select>
            </label>
          </div>
          <div className="form-grid">
            <label>
              Setor
              <input value={form.sector} onChange={(event) => setForm({ ...form, sector: event.target.value })} />
            </label>
            <label>
              Tipo de cadastro
              <input value={form.loginEnabled ? "Login geral" : "Colaborador interno"} readOnly />
            </label>
          </div>
          <div className="form-actions">
            <button className="primary-button" type="submit">
              <Save size={17} /> Salvar cadastro
            </button>
            {editingId && (
              <button
                className="ghost-button"
                type="button"
                onClick={() => {
                  setEditingUser(null);
                  setForm({ name: "", email: "", roleName: "Colaborador", permission: "Usuário", sector: "", shift: "Tarde", loginEnabled: false });
                }}
              >
                <X size={17} /> Cancelar
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="filters-bar">
        <label>
          Buscar
          <span className="input-with-icon">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome, email ou setor" />
          </span>
        </label>
      </div>

      <section className="month-board">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Cargo</th>
                <th scope="col">Permissão</th>
                <th scope="col">Setor</th>
                <th scope="col">Turno</th>
                <th scope="col">Login</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 && <tr><td colSpan={7} className="muted">Nenhum cadastro corresponde à busca.</td></tr>}
              {filteredUsers.map((user) => (
                <tr key={user.id}>
                  <td data-label="Nome">
                    <strong>{user.name}</strong>
                    <small>{user.email}</small>
                  </td>
                  <td data-label="Cargo">{user.roleName}</td>
                  <td data-label="Permissão"><span className={`status-pill ${user.permission === "Admin" ? "red" : user.permission === "Lider" ? "yellow" : "green"}`}>{user.permission}</span></td>
                  <td data-label="Setor">{user.sector || "-"}</td>
                  <td data-label="Turno">{user.shift}</td>
                  <td data-label="Login"><span className={`status-pill ${user.loginEnabled ? "green" : ""}`}>{user.loginEnabled ? "Geral" : "Interno"}</span></td>
                  <td data-label="Ações">
                    {user.loginEnabled ? <span className="muted">Conta geral</span> : <div className="icon-actions">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUser(user);
                          setForm({
                            name: user.name,
                            email: user.email,
                            roleName: user.roleName,
                            permission: user.permission,
                            sector: user.sector,
                            shift: user.shift,
                            loginEnabled: user.loginEnabled,
                          });
                        }}
                        title="Editar"
                      >
                        <Pencil size={15} />
                      </button>
                      <button type="button" onClick={() => window.confirm("Excluir o cadastro interno?") && void setUsers((current) => current.filter((item) => item.id !== user.id))} title="Excluir">
                        <Trash2 size={15} />
                      </button>
                    </div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function SignedInPortal({ user, uid }: { user: PortalUser; uid: string }) {
  const { data, syncStatus, syncError, write } = usePortal(uid, user);
  const [activePage, setActivePage] = useState<PageKey>("dashboard");
  const [tab, setTab] = useState<CartazistaTab>("tools");
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const unsaved = !!draft && draft.text !== data?.note;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  if (syncError || !data) return <PortalSyncScreen error={syncError} />;

  const { users, vacations, birthdays, menus, note } = data;
  const setUsers = (v: StateUpdate<PortalData["users"]>) => write("users", v);
  const setVacations = (v: StateUpdate<PortalData["vacations"]>) => write("vacations", v);
  const setBirthdays = (v: StateUpdate<PortalData["birthdays"]>) => write("birthdays", v);
  const setMenus = (v: StateUpdate<PortalData["menus"]>) => write("menus", v);

  const guardedSetPage = (page: PageKey) => {
    if (syncStatus.mode === "connecting" || !pageEnabled(page)) return;
    const leaderPage = page === "apex" || page === "scale";
    const adminPage = page.startsWith("admin-");
    if (leaderPage && !hasLeaderAccess(user)) return;
    if (adminPage && !hasAdminAccess(user)) return;
    setActivePage(page);
    window.scrollTo(0, 0);
  };

  const openTab = (value: CartazistaTab) => {
    if (syncStatus.mode === "connecting") return;
    setTab(value);
    guardedSetPage("cartazista");
  };
  const dashboard = (
    <Dashboard user={user} vacations={vacations} birthdays={birthdays} menus={menus}
      setActivePage={guardedSetPage} openOrders={() => openTab("orders")} openNotes={() => openTab("notes")} openTools={() => openTab("tools")} />
  );
  const pages: Record<PageKey, ReactNode> = {
    dashboard,
    cartazista: (
      <CartazistaPage
        setActivePage={guardedSetPage}
        uid={uid}
        tab={tab}
        setTab={setTab}
        notes={{ note, draft, setDraft, onSave: text => write("note", text) }}
      />
    ),
    vacations: <VacationPage boards={vacations} setBoards={setVacations} editable={false} />,
    birthdays: <BirthdayPage boards={birthdays} setBoards={setBirthdays} editable={false} />,
    menu: <MenuPage menus={menus} setMenus={setMenus} editable={false} />,
    calculators: <CalculatorsPage />,
    apex: hasLeaderAccess(user) ? <ApexPage /> : dashboard,
    scale: hasLeaderAccess(user) ? <ScaleGeneratorPage /> : dashboard,
    "admin-vacations": hasAdminAccess(user) ? <VacationPage boards={vacations} setBoards={setVacations} editable /> : null,
    "admin-birthdays": hasAdminAccess(user) ? <BirthdayPage boards={birthdays} setBoards={setBirthdays} editable /> : null,
    "admin-menu": hasAdminAccess(user) ? <MenuPage menus={menus} setMenus={setMenus} editable /> : null,
    "admin-users": hasAdminAccess(user) ? <UsersAdminPage owner={user.roleName==="Desenvolvedor"} users={users} setUsers={setUsers} /> : null,
  };

  return (
    <PortalShell
      user={user}
      activePage={activePage}
      setActivePage={guardedSetPage}
      syncStatus={syncStatus}
      onLogout={() => {
        if (unsaved && !window.confirm("Sair e descartar as alterações não salvas nas anotações?")) return;
        if (syncStatus.mode !== "connecting") void signOutPortal().catch(() => window.alert("Não foi possível sair. Tente novamente."));
      }}
    >
      {unsaved && (activePage !== "cartazista" || tab !== "notes") && (
        <div className="notice pending-note">
          <span>Anotação pendente de salvamento.</span>
          <button type="button" className="ghost-button" onClick={() => openTab("notes")}>Revisar anotação</button>
        </div>
      )}
      {pageEnabled(activePage) ? pages[activePage] : dashboard}
    </PortalShell>
  );
}

function App() {
  const [session, setSession] = useState<{ uid: string; email: string | null } | null | undefined>(undefined);
  const [authError,setAuthError]=useState("");
  useEffect(() => subscribePortalAuth(user=>{setSession(user);setAuthError("");},error=>setAuthError(error.message)), []);
  if (session === undefined) return <PortalSyncScreen error={authError} />;
  if (!session) return <LoginScreen />;
  const user = profileFor(session.email);
  if (!user) return <PortalSyncScreen error="Esta conta não tem acesso ao Portal do Cartazista." />;
  return <SignedInPortal key={session.uid} uid={session.uid} user={user} />;
}

export default App;
