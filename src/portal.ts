export type Permission = "Admin" | "Lider" | "Usuário";
export type RoleName = "Desenvolvedor" | "Gerência" | "Lider" | "Colaborador";
export type PortalUser = {
  id: string;
  name: string;
  email: string;
  roleName: RoleName;
  permission: Permission;
  sector: string;
  shift: "Manhã" | "Tarde" | "Noite";
  loginEnabled: boolean;
};

export type MonthlyBoard<T> = {
  id: string;
  year: number;
  month: number;
  title: string;
  notes: string;
  entries: T[];
};

export type VacationEntry = {
  id: string;
  person: string;
  sector: string;
  startDate: string;
  endDate: string;
  returnDate: string;
  status: "Programado" | "Em férias" | "Retornou";
  notes: string;
};

export type BirthdayEntry = {
  id: string;
  person: string;
  sector: string;
  birthday: string;
  message: string;
};

export type MenuDay = {
  id: string;
  date: string;
  title: string;
  items: string[];
  notes: string;
  source: "manual" | "pdf";
};

export type MenuMonth = {
  id: string;
  year: number;
  month: number;
  title: string;
  notes: string;
  days: MenuDay[];
};

export type PortalData = {
  users: PortalUser[];
  vacations: MonthlyBoard<VacationEntry>[];
  birthdays: MonthlyBoard<BirthdayEntry>[];
  menus: MenuMonth[];
  note: string;
};

// Os perfis gerais são contas institucionais. O servidor Cloudflare verifica o ID e a sessão de cada uma.
const institutionalProfiles: PortalUser[] = [
  {
    id: "u-desenvolvedor",
    name: "Desenvolvedor",
    email: "desenvolvedor@loja62.com",
    roleName: "Desenvolvedor",
    permission: "Admin",
    sector: "Desenvolvimento",
    shift: "Manhã",
    loginEnabled: true,
  },
  {
    id: "u-gerente",
    name: "Gerência",
    email: "gerente@loja62.com",
    roleName: "Gerência",
    permission: "Admin",
    sector: "Gestão",
    shift: "Manhã",
    loginEnabled: true,
  },
  {
    id: "u-lider",
    name: "Líder Operacional",
    email: "lider@loja62.com",
    roleName: "Lider",
    permission: "Lider",
    sector: "Operação",
    shift: "Tarde",
    loginEnabled: true,
  },
  {
    id: "u-colaborador",
    name: "Colaborador",
    email: "colaborador@loja62.com",
    roleName: "Colaborador",
    permission: "Usuário",
    sector: "Mercearia",
    shift: "Tarde",
    loginEnabled: true,
  },
];

// Gerência e Líder desativados: identidades históricas permanecem reservadas,
// mas não autenticam nem aparecem no painel de acessos.
export const profiles= institutionalProfiles.filter(p=>p.id==="u-desenvolvedor" || p.id==="u-colaborador");
export function profileFor(email?: string | null) {
  return profiles.find((profile) => profile.email === email?.trim().toLowerCase());
}
export function reservedProfile(email?: string | null,id?: string) {
  return institutionalProfiles.some(p=>p.email===email?.trim().toLowerCase() || p.id===id);
}

export function internalUsers(users: PortalUser[]) {
  return users.filter((u) => !u.loginEnabled && !reservedProfile(u.email,u.id));
}

export function mergeDays(current: MenuDay[], incoming: MenuDay[]) {
  const byDate = new Map(current.map((day) => [day.date, day]));
  const manual = new Set(current.filter((day) => day.source !== 'pdf').map((day) => day.date));
  let skipped = 0;
  let replaced = 0;
  const changes = new Map<string, MenuDay>();
  for (const next of incoming) {
    const old = byDate.get(next.date);
    if (manual.has(next.date) || (old && next.items.length < old.items.length)) {
      skipped++;
      continue;
    }
    if (old) replaced++;
    changes.set(next.date, old ? { ...next, id: old.id } : next);
  }
  const untouched = current.filter((day) => !changes.has(day.date));
  const days = [...untouched, ...changes.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { days, skipped, replaced, imported: changes.size };
}

export type Section = keyof PortalData;

export function storagePath(section: Section, uid: string): [string, string] {
  return section === 'note' ? ['note', uid] : [section, ''];
}

// Temporarily disabled modules are preserved in D1 and can be re-enabled here.
export const portalModules: Record<"vacations" | "menus" | "birthdays", boolean> = {
  vacations: false,
  menus: false,
  birthdays: false,
};

export function sectionEnabled(section: Section): boolean {
  return section !== "vacations" && section !== "menus" && section !== "birthdays" || portalModules[section];
}

export function sectionsFor(profile: PortalUser): Section[] {
  const shared: Section[] = ['birthdays', 'vacations', 'menus', 'note'];
  if (profile.permission === 'Admin') shared.push('users');
  return shared.filter(sectionEnabled);
}

export function mayWrite(profile: PortalUser, section: Section) {
  return sectionEnabled(section) && (profile.permission === 'Admin' || section === 'note');
}

type RecordValue = Record<string, unknown>;
function object(value: unknown): value is RecordValue {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function str(value: unknown, max = 500, min = 0): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

function validDate(value: unknown) {
  if (!str(value, 10, 10) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function knownKeys(v: RecordValue, names: string) {
  const keys = names.split(' ');
  return Object.keys(v).every((key) => keys.includes(key));
}

function items(list: unknown, max: number, test: (value: RecordValue) => boolean) {
  return Array.isArray(list) && list.length <= max
    && list.every((v) => object(v) && str(v.id, 180, 1) && test(v))
    && new Set(list.map((v) => v.id)).size === list.length;
}

function validBoard(v: RecordValue, section: Section) {
  if (!str(v.title) || !str(v.notes, 5000) ||
      !Number.isInteger(v.year) || Number(v.year) < 1900 || Number(v.year) > 2200 ||
      !Number.isInteger(v.month) || Number(v.month) < 0 || Number(v.month) > 11) return false;
  if (section === 'menus') {
    return knownKeys(v, 'id year month title notes days') && items(v.days, 100, d =>
      knownKeys(d, 'id date title source notes items') &&
      validDate(d.date) && str(d.title) && str(d.notes, 5000) &&
      (d.source === 'pdf' || d.source === 'manual') &&
      Array.isArray(d.items) && d.items.length <= 100 && d.items.every((s: unknown) => str(s, 500)));
  }
  return knownKeys(v, 'id year month title notes entries') && items(v.entries, 2000, e => {
    if (!str(e.person, 500, 1) || !str(e.sector)) return false;
    if (section === 'birthdays') {
      return knownKeys(e, 'id person sector birthday message') && validDate(e.birthday) && str(e.message, 5000);
    }
    return knownKeys(e, 'id person sector startDate endDate returnDate status notes') &&
      validDate(e.startDate) && validDate(e.endDate) && (e.returnDate === '' || validDate(e.returnDate)) &&
      ['Programado', 'Em férias', 'Retornou'].includes(String(e.status)) && str(e.notes, 5000);
  });
}

function validInternal(v: RecordValue) {
  return knownKeys(v, 'id name email roleName permission sector shift loginEnabled') &&
    v.loginEnabled === false && !reservedProfile(null,v.id as string) &&
    str(v.name, 250, 1) && str(v.email, 254, 1) && !reservedProfile(v.email) && str(v.sector) &&
    ['Gerência', 'Desenvolvedor', 'Lider', 'Colaborador'].includes(String(v.roleName)) &&
    ['Admin', 'Lider', 'Usuário'].includes(String(v.permission)) &&
    ['Manhã', 'Tarde', 'Noite'].includes(String(v.shift));
}

// Não confie em um conteúdo incompleto: interrompa a gravação em vez de substituir os dados.
export function decodeSection<K extends Section>(key: K, raw: string | null): PortalData[K] {
  if (raw !== null && !str(raw, key === 'note' ? 30000 : 700000)) throw Error('Formato de dados inválido.');
  if (key === 'note') return (raw ?? '') as PortalData[K];
  if (raw === null && key !== 'users') throw Error('Seção ainda não disponível. Atualize o portal em instantes.');
  const list: unknown = JSON.parse(raw ?? '[]');
  if (key === 'users') {
    if (!items(list, 3000, validInternal)) throw Error('Revise o cadastro interno.');
    return [...profiles, ...(list as PortalUser[])] as PortalData[K];
  }
  if (!items(list, 1200, (item) => validBoard(item, key))) {
    throw Error('Dados fora do formato esperado. Os registros foram preservados.');
  }
  return list as PortalData[K];
}

export function encodeSection<K extends Section>(key: K, value: PortalData[K]) {
  const raw = key === 'note' ? value as string :
    JSON.stringify(key === 'users' ? internalUsers(value as PortalUser[]) : value);
  if (new TextEncoder().encode(raw).byteLength > 850000) throw Error('Seção muito grande. Verifique os registros.');
  decodeSection(key, raw);
  return raw;
}

export type Version = { content: string | null; revision: number };

export function readVersion(data?: { content?: unknown; revision?: unknown }): Version {
  if (!data) return { content: null, revision: 0 };
  const revision = data.revision === undefined ? 0 : data.revision;
  if (typeof data.content !== 'string' || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
    throw Error('Formato inválido. Nada foi substituído.');
  }
  return { content: data.content, revision };
}

export function nextVersion(expected: Version, remote: Version, content: string) {
  if (remote.content === content) return null;
  if (remote.revision !== expected.revision || remote.content !== expected.content) {
    throw Error('Outra pessoa atualizou esta seção. Confira os registros antes de tentar novamente.');
  }
  return { content, revision: remote.revision + 1 };
}

// Compara o registro que abriu o formulário com o retrato mais recente da seção.
export function editStillCurrent<T extends { id: string }>(original: T | null, records: T[]) {
  if (!original) return true;
  const current = records.find(record => record.id === original.id);
  return !!current && JSON.stringify(current) === JSON.stringify(original);
}
