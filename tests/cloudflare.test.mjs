import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../worker/index.ts";
import { newCredential,passwordHash } from "../worker/auth.ts";
import { profiles } from "../src/portal.ts";
import { makePasswordProof, newPasswordSalt, generatePassword } from "../src/password.ts";
const origin="https://portal.test";
function fixture(t){
  const sql=new DatabaseSync(":memory:");
  sql.exec(readFileSync(new URL("../migrations/0001_portal.sql",import.meta.url),"utf8"));
  t.after(()=>sql.close());
  class Statement{
    constructor(query,args=[]){this.query=query;this.args=args;}
    bind(...args){return new Statement(this.query,args);}
    async first(){return sql.prepare(this.query).get(...this.args)||null;}
    async all(){return {results:sql.prepare(this.query).all(...this.args)};}
    async run(){return {meta:sql.prepare(this.query).run(...this.args)};}
  }
  const env={DB:{prepare:q=>new Statement(q),async batch(stmts){sql.exec("BEGIN");try{const result=[];for(const s of stmts)result.push(await s.run());sql.exec("COMMIT");return result;}catch(e){sql.exec("ROLLBACK");throw e;}}},ASSETS:{fetch:()=>new Response("portal")}};
  const send=(path,{method="GET",cookie="",body,site=origin,ip="192.0.2.1"}={})=>worker.fetch(new Request(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),"CF-Connecting-IP":ip,...(body===undefined?{}:{"Content-Type":"application/json",Origin:site})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
  async function seed(i){
    const p=typeof i==="number"?profiles[i]:i,c=await newCredential();sql.prepare("INSERT INTO accounts(id,email,salt,password_hash,enabled,updated_at) VALUES(?,?,?,?,1,?)").run(p.id,p.email,c.salt,c.password_hash,Date.now());
    return {email:p.email,password:c.password,id:p.id};
  }
  async function login(account,ip="192.0.2.1"){
    const response=await send("/api/login",{method:"POST",body:account,ip});
    assert.equal(response.status,200);const set=response.headers.get("Set-Cookie");
    assert.match(set,/HttpOnly/);assert.match(set,/Secure/);assert.match(set,/SameSite=Strict/);
    assert.doesNotMatch(await response.clone().text(),/password|salt|token_hash/);
    return set.split(";")[0];
  }
  return {sql,send,seed,login};
}
test("D1 fresh start is empty, database health works without leaking private data; auth is fail-closed",async t=>{
 const f=fixture(t);
 assert.equal((await f.send("/api/health")).status,200);
 assert.equal((await f.send("/api/sections")).status,401);
 assert.equal((await f.send("/api/access")).status,401);
 assert.deepEqual(await (await f.send("/api/session")).json(),{user:null});
 const a=await f.seed(0);
 assert.equal((await f.send("/api/login",{method:"POST",body:{email:a.email,password:"errada"}})).status,401);
 assert.equal((await f.send("/api/login",{method:"POST",body:a,site:"https://bad.test"})).status,403);
 const c=await f.login(a);
 const {sections}=await (await f.send("/api/sections",{cookie:c})).json();
 assert.deepEqual(Object.keys(sections).sort(),["note","users"]);
 assert.deepEqual(sections.note,{content:null,revision:0});
 for(const key of ["users"])assert.deepEqual(sections[key],{content:"[]",revision:0});
 for(const key of ["menus","vacations","birthdays"]) assert.equal(sections[key],undefined);
 const row=f.sql.prepare("SELECT * FROM accounts").get();
 assert.notEqual(row.password_hash,a.password);
 assert.equal(await passwordHash(row.salt,a.password),row.password_hash);
 assert.notEqual(f.sql.prepare("SELECT token_hash FROM sessions").get().token_hash,c.split("=")[1]);
 assert.equal((await f.send("/api/logout",{method:"POST",cookie:c,body:{}})).status,200);
 assert.equal((await f.send("/api/sections",{cookie:c})).status,401);
});
test("roles enforced on server; notes isolated; version conflict is atomic",async t=>{
 const f=fixture(t),a=await f.seed(0),b=await f.seed(1),ca=await f.login(a),cb=await f.login(b);
 const put=(key,cookie,expected,content)=>f.send("/api/sections/"+key,{method:"PUT",cookie,body:{expected,content}});
 assert.equal((await put("birthdays",cb,{content:"[]",revision:0},"[]")).status,403);
 assert.equal((await put("users",cb,{content:"[]",revision:0},"[]")).status,403);
 assert.equal((await f.send("/api/access",{cookie:cb})).status,403);
 assert.equal((await put("users",ca,{content:"[]",revision:0},"{}")).status,400);
 assert.equal((await put("note",ca,{content:null,revision:0},"nota A")).status,200);
 assert.equal((await put("note",cb,{content:null,revision:0},"nota B")).status,200);
 const [va,vb]=await Promise.all([f.send("/api/sections",{cookie:ca}),f.send("/api/sections",{cookie:cb})].map(async x=>(await (await x).json()).sections));
 assert.equal(va.note.content,"nota A");assert.equal(vb.note.content,"nota B");assert.equal(vb.users,undefined);assert.deepEqual(Object.keys(vb),["note"]);
 const sameBase=va.note;
 const results=await Promise.all([put("note",ca,sameBase,"alteração 1"),put("note",ca,sameBase,"alteração 2")]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const fresh=(await (await f.send("/api/sections",{cookie:ca})).json()).sections.note;
 assert.equal(fresh.revision,2);assert.match(fresh.content,/alteração [12]/);
 assert.equal((await put("note",ca,sameBase,fresh.content)).status,200);
 assert.equal((await put("note",ca,{content:fresh.content,revision:2},"a".repeat(30001))).status,400);
});
test("developer provisions, rotates and disables collaborator; retired roles cannot access",async t=>{
 const f=fixture(t),owner=await f.seed(0),co=await f.login(owner);
 const retired=[{id:"u-gerente",email:"gerente@loja62.com"},{id:"u-lider",email:"lider@loja62.com"}];
 for(const r of retired){
  const account=await f.seed(r);
  assert.equal((await f.send("/api/login",{method:"POST",body:account})).status,401);
  const legacyToken="1".repeat(64);
  const {hash}=await import("../worker/auth.ts");
  f.sql.prepare("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(?,?,?)").run(await hash(legacyToken),r.id,Date.now()+600000);
  assert.equal((await f.send("/api/sections",{cookie:"__Host-portal62="+legacyToken})).status,401);
  f.sql.prepare("DELETE FROM sessions WHERE account_id=?").run(r.id);
  assert.equal((await f.send("/api/access",{method:"POST",cookie:co,body:{id:r.id,action:"rotate"}})).status,400);
 }
 const access=(cookie,id,action)=>f.send("/api/access",{method:"POST",cookie,body:{id,action}});
 assert.equal((await access(co,"u-desenvolvedor","rotate")).status,400);
 const created=await access(co,"u-colaborador","rotate");
 assert.equal(created.status,200);const first=await created.json();assert.match(first.password,/^[a-f0-9]{48}$/);
 const c1=await f.login(first);
 assert.equal((await access(c1,"u-desenvolvedor","rotate")).status,403);
 const next=await (await access(co,"u-colaborador","rotate")).json();assert.notEqual(next.password,first.password);
 assert.equal((await f.send("/api/sections",{cookie:c1})).status,401);
 assert.equal((await f.send("/api/login",{method:"POST",body:first})).status,401);
 const c2=await f.login(next);assert.equal((await access(co,"u-colaborador","disable")).status,200);
 assert.equal((await f.send("/api/sections",{cookie:c2})).status,401);
 assert.equal((await f.send("/api/login",{method:"POST",body:next})).status,401);
 const accounts=await (await f.send("/api/access",{cookie:co})).json();
 assert.deepEqual(accounts.accounts.map(a=>a.id),["u-desenvolvedor","u-colaborador"]);
 assert.equal(accounts.accounts.find(a=>a.id==="u-colaborador").enabled,false);
 assert.doesNotMatch(JSON.stringify(accounts),/password|salt|hash/);
});
test("custom password: browser proof, no persistent plaintext, rotate collaborator and revoke sessions",async t=>{
 const f=fixture(t),owner=await f.seed(0),co=await f.login(owner),collab=await f.seed(1),old=await f.login(collab);
 const password=generatePassword(),clientSalt=newPasswordSalt(),proof=await makePasswordProof(password,{scheme:"pbkdf2-v2",salt:clientSalt});
 assert.equal(proof.password.length,64);
 assert.equal((await f.send("/api/access",{method:"POST",cookie:old,body:{id:collab.id,action:"set",clientSalt,proof:proof.password}})).status,403);
 const saved=await f.send("/api/access",{method:"POST",cookie:co,body:{id:collab.id,action:"set",clientSalt,proof:proof.password}});
 assert.equal(saved.status,200);assert.doesNotMatch(await saved.text(),/password|proof|salt/);
 const row=f.sql.prepare("SELECT password_hash,salt FROM accounts WHERE id=?").get(collab.id);
 assert.ok(row.password_hash.startsWith("p2:"+clientSalt+":"));
 assert.ok(!row.password_hash.includes(password)&&!row.password_hash.includes(proof.password)&&row.salt!==clientSalt);
 assert.equal((await f.send("/api/sections",{cookie:old})).status,401);
 assert.equal((await f.send("/api/login",{method:"POST",body:collab})).status,401);
 const params=await (await f.send("/api/login-parameters",{method:"POST",body:{email:collab.email}})).json();
 assert.deepEqual(params,{scheme:"pbkdf2-v2",salt:clientSalt});
 const proof2=await makePasswordProof(password,params);
 assert.equal((await f.send("/api/login",{method:"POST",body:{email:collab.email,password}})).status,401);
 const session=await f.login({email:collab.email,...proof2});assert.equal((await f.send("/api/sections",{cookie:session})).status,200);
});
test("developer changes own password only with current proof, retains current session and revokes others",async t=>{
 const f=fixture(t),owner=await f.seed(0),co=await f.login(owner),other=await f.login(owner);
 const clientSalt=newPasswordSalt(),password=generatePassword(),proof=await makePasswordProof(password,{scheme:"pbkdf2-v2",salt:clientSalt});
 const submit=current=>f.send("/api/access",{method:"POST",cookie:co,body:{id:owner.id,action:"set",clientSalt,proof:proof.password,current}});
 assert.equal((await submit(undefined)).status,400);
 assert.equal((await submit({scheme:"legacy",password:"wrong"})).status,400);
 assert.equal((await submit({scheme:"legacy",password:owner.password})).status,200);
 assert.equal((await f.send("/api/session",{cookie:co})).status,200);
 assert.ok((await (await f.send("/api/session",{cookie:co})).json()).user);
 assert.equal((await f.send("/api/sections",{cookie:other})).status,401);
 assert.equal((await f.send("/api/login",{method:"POST",body:owner})).status,401);
 const newSession=await f.login({email:owner.email,...proof});
 assert.equal((await f.send("/api/sections",{cookie:newSession})).status,200);
 assert.equal((await f.send("/api/access",{method:"POST",cookie:co,body:{id:owner.id,action:"disable"}})).status,400);
});
test("login throttles abusive IP, and session expiry is enforced",async t=>{
 const f=fixture(t),a=await f.seed(0);
 for(let i=0;i<16;i++)assert.equal((await f.send("/api/login",{method:"POST",body:{email:"fake@loja62.com",password:"bad"},ip:"192.0.2.99"})).status,401);
 assert.equal((await f.send("/api/login",{method:"POST",body:a,ip:"192.0.2.99"})).status,429);
 const c=await f.login(a);f.sql.prepare("UPDATE sessions SET expires_at=0").run();
 assert.deepEqual(await (await f.send("/api/session",{cookie:c})).json(),{user:null});
 assert.equal((await f.send("/api/sections",{cookie:c})).status,401);
});

test("disabled modules remain in D1, but do not expose or modify their data",async t=>{
 const f=fixture(t),a=await f.seed(0),c=await f.login(a);
 const original=JSON.stringify([{id:"legacy-data",title:"Preservado"}]);
 for(const key of ["menus","vacations","birthdays"]){
  f.sql.prepare("UPDATE portal_sections SET content=?,revision=7 WHERE section=? AND owner_uid=''").run(original,key);
  const request=await f.send("/api/sections/"+key,{method:"PUT",cookie:c,body:{expected:{content:original,revision:7},content:"[]"}});
  assert.equal(request.status,403);
  assert.equal((await request.json()).code,"module-disabled");
  assert.deepEqual({...f.sql.prepare("SELECT content,revision FROM portal_sections WHERE section=?").get(key)},{content:original,revision:7});
 }
 const {sections}=await (await f.send("/api/sections",{cookie:c})).json();
 assert.equal(sections.menus,undefined);assert.equal(sections.vacations,undefined);assert.equal(sections.birthdays,undefined);assert.ok(sections.users);
 assert.equal((await f.send("/api/health")).status,200);
});
