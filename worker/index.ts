import { decodeSection, mayWrite, sectionEnabled, profileFor, profiles, sectionsFor, type Section, type Version, type PortalUser } from "../src/portal.ts";
import { hash, newCredential, randomSecret, passwordParameters, verifyPassword, credentialFromProof } from "./auth.ts";

interface Env { DB: D1Database; ASSETS: Fetcher }
type Account = { id: string; email: string; salt: string; password_hash: string; enabled: number };
type SectionRow = { section: Section; content: string; revision: number };
type Session = { uid: string; email: string; profile: PortalUser; tokenHash: string };
const COOKIE = "__Host-portal62";
const SESSION_MS = 12*60*60*1000;
const noStore = { "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff", "Referrer-Policy":"same-origin" };
const json = (data:unknown,status=200,extra:HeadersInit={}) => Response.json(data,{status,headers:{...noStore,...extra}});
const err = (message:string,status:number,code?:string) => json({error:message,code},status);
const publicSession = (session:Session) => ({uid:session.uid,email:session.email});
const cookie = (value:string,clear=false) => COOKIE+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Strict"+(clear?"; Max-Age=0":"");
const sectionNames: Section[] = ["birthdays","vacations","menus","note","users"];
const sectionName = (name:string):name is Section => sectionNames.includes(name as Section);
const getCookie = (req:Request) => (req.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(COOKIE+"="))?.slice(COOKIE.length+1)||"";
async function sessionFor(req:Request,env:Env):Promise<Session|null> {
  const token=getCookie(req);
  if(!/^[a-f0-9]{64}$/.test(token)) return null;
  const tokenHash=await hash(token);
  const row=await env.DB.prepare(`SELECT a.id,a.email FROM sessions s JOIN accounts a ON a.id=s.account_id
    WHERE s.token_hash=? AND s.expires_at>? AND a.enabled=1`).bind(tokenHash,Date.now()).first<{id:string;email:string}>();
  const profile=profileFor(row?.email);
  return row&&profile&&profile.id===row.id ? {uid:row.id,email:row.email,profile,tokenHash} : null;
}
function sameOrigin(req:Request) {
  return req.headers.get("origin")===new URL(req.url).origin && (req.headers.get("content-type")||"").split(";")[0]==="application/json";
}
async function body(req:Request,limit:number):Promise<Record<string,unknown>> {
  if(Number(req.headers.get("content-length")||0)>limit) throw new Error("body");
  const raw=await req.text();
  if(new TextEncoder().encode(raw).byteLength>limit) throw new Error("body");
  const value=JSON.parse(raw);
  if(!value||typeof value!=="object"||Array.isArray(value)) throw new Error("body");
  return value;
}
async function limited(env:Env,key:string,max:number,windowMs:number) {
  const now=Date.now();
  const row=await env.DB.prepare(`INSERT INTO login_limits(key,hits,reset_at) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN reset_at<=? THEN 1 ELSE MIN(hits+1,10000) END,
    reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END RETURNING hits`)
    .bind(key,now+windowMs,now,now).first<{hits:number}>();
  return !row||row.hits>max;
}
async function login(req:Request,env:Env) {
  let input:Record<string,unknown>;
  try{input=await body(req,4096);}catch{return err("Dados de acesso inválidos.",400);}
  if(typeof input.email!=="string"||typeof input.password!=="string"||input.email.length>254||input.password.length>256) return err("E-mail ou senha incorretos.",401);
  const email=input.email.trim().toLowerCase(), password=input.password.trim();
  const ip=req.headers.get("CF-Connecting-IP")||"local";
  await env.DB.prepare("DELETE FROM login_limits WHERE reset_at<=?").bind(Date.now()).run();
  if(await limited(env,"ip:"+await hash(ip),16,5*60000)) return err("Muitas tentativas. Aguarde alguns minutos.",429,"rate-limited");
  const profile=profileFor(email);
  if(!profile) return err("E-mail ou senha incorretos.",401);
  if(await limited(env,"account:"+profile.id,30,10*60000)) return err("Muitas tentativas. Aguarde alguns minutos.",429,"rate-limited");
  const account=await env.DB.prepare("SELECT id,email,salt,password_hash,enabled FROM accounts WHERE id=? AND email=?").bind(profile.id,email).first<Account>();
  if(!account||!account.enabled||!await verifyPassword(account,password,input.scheme)) return err("E-mail ou senha incorretos.",401);
  const token=randomSecret(32), tokenHash=await hash(token);
  // Confirm the credential was not rotated between validation and session creation.
  const now=Date.now();
  const created=await env.DB.prepare(`INSERT INTO sessions(token_hash,account_id,expires_at)
    SELECT ?,id,? FROM accounts WHERE id=? AND password_hash=? AND enabled=1 RETURNING account_id`)
    .bind(tokenHash,now+SESSION_MS,account.id,account.password_hash).first<{account_id:string}>();
  if(!created)return err("E-mail ou senha incorretos.",401);
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at<=?").bind(now).run();
  await env.DB.prepare("DELETE FROM login_limits WHERE key=?").bind("account:"+profile.id).run();
  return json({user:{uid:account.id,email:account.email}},200,{"Set-Cookie":cookie(token)});
}
async function loginParameters(req:Request,env:Env) {
  let input:Record<string,unknown>;
  try{input=await body(req,4096);}catch{return err("Dados inválidos.",400);}
  if(typeof input.email!=="string"||input.email.length>254)return err("Dados inválidos.",400);
  const ip=req.headers.get("CF-Connecting-IP")||"local";
  if(await limited(env,"params:"+await hash(ip),100,5*60000))return err("Muitas tentativas. Aguarde alguns minutos.",429,"rate-limited");
  const profile=profileFor(input.email);
  const account=profile?await env.DB.prepare("SELECT password_hash FROM accounts WHERE id=? AND enabled=1").bind(profile.id).first<{password_hash:string}>():null;
  // Existing legacy keys need no client KDF. Unknown and disabled profiles
  // receive a dummy salt, never a reusable credential.
  return json(account?passwordParameters(account.password_hash):{scheme:"pbkdf2-v2",salt:randomSecret(16)});
}
async function sections(env:Env,session:Session) {
  const allowed=sectionsFor(session.profile);
  const shared=allowed.filter(key=>key!=="note");
  const sharedClause=shared.length ? `(owner_uid='' AND section IN (${shared.map(()=>"?").join(",")}))` : "0";
  const all=await env.DB.prepare(`SELECT section,content,revision FROM portal_sections WHERE
     ${sharedClause} OR (section='note' AND owner_uid=?)`).bind(...shared,session.uid).all<SectionRow>();
  const result:Partial<Record<Section,Version>>={};
  for(const row of all.results) result[row.section]={content:row.content,revision:row.revision};
  if(!result.note) result.note={content:null,revision:0};
  if(!sectionsFor(session.profile).every(key=>key in result)) return err("Uma seção não está disponível. Nenhum dado foi alterado.",503);
  return json({sections:result});
}
async function saveSection(req:Request,env:Env,session:Session,key:Section) {
  if(!sectionEnabled(key))return err("Este módulo está desativado.",403,"module-disabled");
  if(!mayWrite(session.profile,key))return err("Acesso negado para este perfil.",403,"permission-denied");
  let input:Record<string,unknown>;
  try{input=await body(req,1_800_000);}catch{return err("Dados inválidos ou muito grandes.",400);}
  const content=input.content,expected=input.expected as Version|undefined;
  if(typeof content!=="string"||!expected||!Number.isSafeInteger(expected.revision)||expected.revision<0||
     !(typeof expected.content==="string"||(expected.content===null&&expected.revision===0))||new TextEncoder().encode(content).byteLength>850000)
    return err("Dados inválidos.",400);
  try{decodeSection(key,content);}catch{return err("Dados fora do formato esperado. Revise os registros.",400);}
  const scope=key==="note"?session.uid:"";
  const read=()=>env.DB.prepare("SELECT content,revision FROM portal_sections WHERE section=? AND owner_uid=?").bind(key,scope).first<Version>();
  // Atomic compare-and-swap. Never overwrite a concurrent change.
  let updated:Version|null;
  if(expected.content===null) {
    if(key!=="note")return err("Seção indisponível. Atualize e tente novamente.",409);
    updated=await env.DB.prepare("INSERT INTO portal_sections(section,owner_uid,content,revision) VALUES(?,?,?,1) ON CONFLICT(section,owner_uid) DO NOTHING RETURNING content,revision").bind(key,scope,content).first<Version>();
  } else {
    updated=await env.DB.prepare("UPDATE portal_sections SET content=?,revision=revision+1 WHERE section=? AND owner_uid=? AND revision=? AND content=? AND content<>? RETURNING content,revision")
      .bind(content,key,scope,expected.revision,expected.content,content).first<Version>();
  }
  if(updated)return json({version:updated});
  const current=await read();
  if(current?.content===content)return json({version:current});
  return err("Outra pessoa atualizou esta seção. Confira os registros antes de tentar novamente.",409,"conflict");
}
async function access(req:Request,env:Env,session:Session) {
  if(session.profile.roleName!=="Desenvolvedor")return err("Somente o desenvolvedor gerencia os acessos.",403);
  if(req.method==="GET") {
    const rows=await env.DB.prepare("SELECT id,enabled,updated_at FROM accounts").all<{id:string;enabled:number;updated_at:number}>();
    return json({accounts:profiles.map(p=>({id:p.id,email:p.email,roleName:p.roleName,enabled:!!rows.results.find(r=>r.id===p.id&&r.enabled)}))});
  }
  if(req.method!=="POST")return err("Método não permitido.",405);
  let input:Record<string,unknown>;try{input=await body(req,4096);}catch{return err("Dados inválidos.",400);}
  const profile=profiles.find(p=>p.id===input.id);
  if(!profile)return err("Perfil indisponível.",400);
  if(input.action==="disable") {
    if(profile.id===session.uid)return err("A conta principal não pode ser desativada pelo painel.",400);
    await env.DB.batch([env.DB.prepare("UPDATE accounts SET enabled=0,updated_at=? WHERE id=?").bind(Date.now(),profile.id),env.DB.prepare("DELETE FROM sessions WHERE account_id=?").bind(profile.id)]);
    return json({ok:true});
  }
  if(input.action==="set") {
    if(typeof input.clientSalt!=="string"||!/^[a-f0-9]{32}$/.test(input.clientSalt)||
       typeof input.proof!=="string"||!/^[a-f0-9]{64}$/.test(input.proof))return err("Nova senha inválida.",400);
    const credential=await credentialFromProof(input.clientSalt,input.proof);
    const now=Date.now();
    if(profile.id===session.uid) {
      if(await limited(env,"change:"+session.uid,8,5*60000))return err("Muitas tentativas. Aguarde alguns minutos.",429,"rate-limited");
      const current=input.current as {password?:unknown;scheme?:unknown}|undefined;
      if(!current||typeof current.password!=="string"||current.password.length>256)return err("Informe a senha atual da conta principal.",400);
      const account=await env.DB.prepare("SELECT id,email,salt,password_hash,enabled FROM accounts WHERE id=? AND enabled=1").bind(session.uid).first<Account>();
      if(!account||!await verifyPassword(account,current.password.trim(),current.scheme))return err("Senha atual incorreta.",400,"wrong-password");
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE accounts SET salt=?,password_hash=?,updated_at=? WHERE id=? AND enabled=1 AND password_hash=? AND EXISTS(SELECT 1 FROM sessions WHERE token_hash=? AND account_id=? AND expires_at>?)")
          .bind(credential.salt,credential.password_hash,now,profile.id,account.password_hash,session.tokenHash,session.uid,now),
        env.DB.prepare("DELETE FROM sessions WHERE account_id=? AND token_hash<>? AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND password_hash=?)").bind(profile.id,session.tokenHash,profile.id,credential.password_hash)
      ]);
      if(Number(results[0]?.meta?.changes)!==1)return err("O acesso mudou. Confira e tente novamente.",409);
      await env.DB.prepare("DELETE FROM login_limits WHERE key=?").bind("change:"+session.uid).run();
    }else {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO accounts(id,email,salt,password_hash,enabled,updated_at) VALUES(?,?,?,?,1,?)
          ON CONFLICT(id) DO UPDATE SET email=excluded.email,salt=excluded.salt,password_hash=excluded.password_hash,enabled=1,updated_at=excluded.updated_at`)
          .bind(profile.id,profile.email,credential.salt,credential.password_hash,now),
        env.DB.prepare("DELETE FROM sessions WHERE account_id=?").bind(profile.id)
      ]);
    }
    return json({ok:true,email:profile.email});
  }
  if(profile.id===session.uid)return err("Para alterar a senha da conta principal, informe a senha atual.",400);
  if(input.action!=="rotate")return err("Ação inválida.",400);
  const {password,salt,password_hash}=await newCredential();
  await env.DB.batch([env.DB.prepare(`INSERT INTO accounts(id,email,salt,password_hash,enabled,updated_at) VALUES(?,?,?,?,1,?)
      ON CONFLICT(id) DO UPDATE SET email=excluded.email,salt=excluded.salt,password_hash=excluded.password_hash,enabled=1,updated_at=excluded.updated_at`).bind(profile.id,profile.email,salt,password_hash,Date.now()),
    env.DB.prepare("DELETE FROM sessions WHERE account_id=?").bind(profile.id)]);
  return json({ok:true,password,email:profile.email});
}
async function api(req:Request,env:Env,path:string) {
  if(req.method!=="GET"&&req.method!=="HEAD"&&!sameOrigin(req))return err("Origem inválida.",403);
  if(path==="/api/health"&&req.method==="GET") {
    const row=await env.DB.prepare("SELECT COUNT(*) AS count FROM portal_sections WHERE owner_uid=''").first<{count:number}>();
    return row?.count===4?json({ok:true,storage:"cloudflare-d1"}):err("Banco ainda não inicializado.",503);
  }
  if(path==="/api/login-parameters"&&req.method==="POST")return loginParameters(req,env);
  if(path==="/api/login"&&req.method==="POST")return login(req,env);
  const session=await sessionFor(req,env);
  if(path==="/api/session"&&req.method==="GET")return json({user:session?publicSession(session):null});
  if(path==="/api/logout"&&req.method==="POST") {
    if(session)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(session.tokenHash).run();
    return json({ok:true},200,{"Set-Cookie":cookie("",true)});
  }
  if(!session)return err("Sessão expirada. Entre novamente.",401,"session-expired");
  if(path==="/api/sections"&&req.method==="GET")return sections(env,session);
  if(path==="/api/access")return access(req,env,session);
  const name=path.match(/^\/api\/sections\/([^/]+)$/)?.[1];
  if(name&&sectionName(name)&&req.method==="PUT")return saveSection(req,env,session,name);
  return err("Recurso não encontrado.",404);
}
export default {async fetch(req:Request,env:Env) {
  const path=new URL(req.url).pathname;
  try {
    if(path.startsWith("/api/"))return await api(req,env,path);
    return await env.ASSETS.fetch(req);
  } catch { return err("Não foi possível concluir a operação. Verifique a conexão e tente novamente.",503,"unavailable"); }
}};
