import { useEffect, useRef, useState } from "react";
import { subscribeSection, saveSection } from "./firebase";
import { decodeSection, encodeSection, sectionsFor, mayWrite, type PortalUser, type PortalData, type Section, type Version } from "./portal";

export type SyncStatus = {
  mode: "connecting" | "firebase" | "error";
  label: string;
  detail: string;
};

export type StateUpdate<T> = T | ((current: T) => T);

const connected: SyncStatus = { mode: "firebase", label: "Sincronizado", detail: "Dados confirmados pelo Firestore." };
const waiting: SyncStatus = { mode: "connecting", label: "Salvando…", detail: "Confirmando alterações no servidor." };

function detailOf(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "permission-denied") return "Acesso negado para este perfil. Procure a administração da loja.";
    return "Falha de conexão com o Firebase. Verifique a internet e tente de novo.";
  }
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

// O componente que usa este hook é remontado a cada troca de UID.
export function usePortal(uid: string, profile: PortalUser) {
  type Snapshot = { data: PortalData; versions: Partial<Record<Section, Version>> };
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const data = snapshot?.data ?? null;
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(connected);
  const [syncError, setSyncError] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    const sections = sectionsFor(profile);
    const state: PortalData = { users: [], vacations: [], birthdays: [], menus: [], note: "" };
    let active = true;
    let ready = false;
    const versions: Snapshot["versions"] = {};
    const received = new Set<Section>();
    const slow = window.setTimeout(() => {
      if (!ready && active) setSyncError("Sem resposta do banco. Confira a conexão e tente novamente.");
    }, 18000);
    const fail = (error: Error) => {
      if (active) {
        window.clearTimeout(slow);
        active = false;
        setSyncError(detailOf(error));
      }
    };
    const subscriptions: Array<() => void> = [];
    function receive<K extends Section>(section: K, value: Version) {
      if (!active) return;
      if (!ready) setSyncError("");
      state[section] = decodeSection(section, value.content);
      versions[section] = value;
      received.add(section);
      if (received.size === sections.length) {
        if (!ready) {
          ready = true;
          window.clearTimeout(slow);
          // Remove apenas o cache antigo desta aplicação após a primeira leitura confirmada.
          try {
            for (const key of ["portal-loja62-current-user", "portal-loja62-data", "portal-loja62-users"]) {
              localStorage.removeItem(key);
            }
          } catch { /* Armazenamento local indisponível. */ }
        }
        setSnapshot({ data: { ...state }, versions: { ...versions } });
      }
    }
    try {
      for (const section of sections) {
        subscriptions.push(subscribeSection(section, uid, v => receive(section, v), fail));
      }
    } catch (error) { fail(Error(detailOf(error))); }
    return () => {
      active = false;
      window.clearTimeout(slow);
      subscriptions.forEach(stop => stop());
    };
  }, [uid, profile]);

  async function write<K extends Section>(section: K, value: StateUpdate<PortalData[K]>): Promise<boolean> {
    const previous = snapshot?.versions[section];
    if (busy.current || !data || previous === undefined || !mayWrite(profile, section)) return false;
    busy.current = true;
    setSyncStatus(waiting);
    try {
      const next = typeof value === "function" ? value(data[section]) : value;
      const content = encodeSection(section, next);
      await saveSection(section, uid, previous, content);
      setSyncStatus(connected);
      return true;
    } catch (error) {
      setSyncStatus({ mode: "error", label: "Não salvo", detail: detailOf(error) });
      return false;
    } finally {
      busy.current = false;
    }
  }

  return { data, syncStatus, syncError, write };
}
