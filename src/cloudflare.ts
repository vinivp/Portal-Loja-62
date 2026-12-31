import { makePasswordProof, newPasswordSalt, passwordMinimum, type PasswordParameters } from "./password";
import type { Section, Version } from "./portal";

export type PortalSession = {uid:string;email:string};
export type AccessAccount = {id:string;email:string;roleName:string;enabled:boolean};
export class PortalApiError extends Error {
  readonly code:string;
  readonly status:number;
  constructor(message:string,status:number,code:string){super(message);this.status=status;this.code=code;}
}
const listeners = new Set<(user:PortalSession|null)=>void>();
function emit(user:PortalSession|null) { for(const callback of listeners) callback(user); }
async function request<T>(path:string,method="GET",body?:unknown):Promise<T> {
  let response:Response;
  try{
    response=await fetch("/api/"+path,{method,credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(15000),
      ...(body===undefined?{}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
  }catch{throw new PortalApiError("Sem conexão com o portal. Verifique a internet e tente novamente.",503,"network");}
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result) {
    if(response.status===401&&path!=="login")emit(null);
    throw new PortalApiError(result?.error||"Não foi possível consultar o portal.",response.status,result?.code||"unavailable");
  }
  return result as T;
}
export async function loadSections(){
  return (await request<{sections:Partial<Record<Section,Version>>}>("sections")).sections;
}
export async function saveSection(section:Section,expected:Version,content:string) {
  return (await request<{version:Version}>("sections/"+section,"PUT",{expected,content})).version;
}
async function loginProof(email:string,password:string){
  const params=await request<PasswordParameters>("login-parameters","POST",{email});
  return makePasswordProof(password,params);
}
export async function signInPortal(email:string,password:string){
  const proof=await loginProof(email,password);
  const result=await request<{user:PortalSession}>("login","POST",{email,...proof});
  emit(result.user);
}
export async function signOutPortal(){
  await request("logout","POST",{});
  emit(null);
}
export function subscribePortalAuth(callback:(user:PortalSession|null)=>void,onError:(error:Error)=>void){
  listeners.add(callback);
  let active=true;
  let started=false;
  let generation=0;
  const changed=()=>{generation++;};
  listeners.add(changed);
  async function check(){
    const current=generation;
    try{
      const {user}=await request<{user:PortalSession|null}>("session");
      if(active&&current===generation){callback(user);started=true;}
    }catch(error){if(active&&!started)onError(error instanceof Error?error:Error("Não foi possível verificar o acesso."));}
  }
  void check();
  const interval=window.setInterval(()=>{if(!document.hidden)void check();},60000);
  return ()=>{active=false;window.clearInterval(interval);listeners.delete(callback);listeners.delete(changed);};
}
export async function listAccessAccounts(){return (await request<{accounts:AccessAccount[]}>("access")).accounts;}
export async function changeAccess(id:string,action:"rotate"|"disable"){return request<{ok:boolean;password?:string;email?:string}>("access","POST",{id,action});}

export async function setAccessPassword(account:AccessAccount,password:string,currentPassword?:string){
  const trimmed=password.trim();
  if(trimmed.length<passwordMinimum||trimmed.length>256)throw Error("Use uma senha com 15 a 256 caracteres.");
  const clientSalt=newPasswordSalt();
  const {password:proof}=await makePasswordProof(trimmed,{scheme:"pbkdf2-v2",salt:clientSalt});
  const current=currentPassword===undefined?undefined:await loginProof(account.email,currentPassword);
  return request<{ok:boolean;email:string}>("access","POST",{id:account.id,action:"set",clientSalt,proof,current});
}
