import { useEffect, useRef, useState } from "react";
import { loadSections, saveSection, PortalApiError } from "./cloudflare";
import { decodeSection, encodeSection, sectionsFor, mayWrite, type PortalUser, type PortalData, type Section, type Version } from "./portal";

export type SyncStatus = {
  mode: "connecting" | "cloudflare" | "error";
  label: string;
  detail: string;
};
export type StateUpdate<T> = T | ((current: T) => T);
const connected: SyncStatus = { mode:"cloudflare",label:"Sincronizado",detail:"Dados confirmados pelo banco Cloudflare D1." };
const waiting: SyncStatus = { mode:"connecting",label:"Salvando…",detail:"Confirmando alterações no servidor." };
function detailOf(error:unknown){
  return error instanceof Error?error.message:"Não foi possível concluir a operação.";
}
type Snapshot={data:PortalData;versions:Partial<Record<Section,Version>>};
function emptyData():PortalData{return {users:[],vacations:[],birthdays:[],menus:[],note:""};}
function combine(previous:Snapshot|null, fresh:Partial<Record<Section,Version>>, profile:PortalUser):Snapshot {
  const data=previous?{...previous.data}:emptyData(),versions={...previous?.versions};
  for(const section of sectionsFor(profile)){
    const incoming=fresh[section];
    if(!incoming){if(!versions[section])throw Error("Seção indisponível. Atualize o portal.");continue;}
    if(versions[section]&&versions[section].revision>incoming.revision)continue;
    // Validation is deliberately kept on both server and client.
    const assign=<K extends Section>(key:K)=>{data[key]=decodeSection(key,incoming.content);versions[key]=incoming;};
    assign(section);
  }
  return {data,versions};
}
export function usePortal(uid:string,profile:PortalUser){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [syncStatus,setSyncStatus]=useState<SyncStatus>(connected);
  const [syncError,setSyncError]=useState("");
  const busy=useRef(false);
  const current=useRef<Snapshot|null>(null);
  const active=useRef(true);

  useEffect(()=>{
    active.current=true;
    let live=true;
    let polling=false;
    async function poll(){
      if(!live||polling||busy.current)return;
      polling=true;
      try{
        const fresh=await loadSections();
        if(!live)return;
        const next=combine(current.current,fresh,profile);
        current.current=next;setSnapshot(next);setSyncError("");
        setSyncStatus(previous=>previous.label==="Sem sincronização"?connected:previous);
      }catch(error){
        if(live){
          if(!current.current)setSyncError(detailOf(error));
          else setSyncStatus({mode:"error",label:"Sem sincronização",detail:detailOf(error)});
        }
      }finally{polling=false;}
    }
    void poll();
    const interval=window.setInterval(()=>{if(!document.hidden)void poll();},20000);
    const visible=()=>{if(!document.hidden)void poll();};
    document.addEventListener("visibilitychange",visible);
    return ()=>{live=false;active.current=false;window.clearInterval(interval);document.removeEventListener("visibilitychange",visible);};
  },[uid,profile]);

  async function write<K extends Section>(section:K,value:StateUpdate<PortalData[K]>):Promise<boolean>{
    const base=current.current,previous=base?.versions[section];
    if(busy.current||!base||!previous||!mayWrite(profile,section))return false;
    busy.current=true;setSyncStatus(waiting);
    try{
      const next=typeof value==="function"?value(base.data[section]):value;
      const content=encodeSection(section,next);
      const saved=await saveSection(section,previous,content);
      if(active.current){
        const merged=combine(current.current,{[section]:saved},profile);
        current.current=merged;setSnapshot(merged);setSyncStatus(connected);
      }
      return true;
    }catch(error){
      if(active.current){
        setSyncStatus({mode:"error",label:"Não salvo",detail:detailOf(error)});
        if(error instanceof PortalApiError&&error.code==="conflict"){
          try{
            const fresh=await loadSections();
            if(active.current){const merged=combine(current.current,fresh,profile);current.current=merged;setSnapshot(merged);}
          }catch{/* keep the failure visible */}
        }
      }
      return false;
    }finally{busy.current=false;}
  }
  return {data:snapshot?.data??null,syncStatus,syncError,write};
}
