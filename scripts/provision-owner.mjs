// Generate a fresh developer login for a new D1 database.
// Run once with a private output directory, never inside the public repository.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { newCredential } from "../worker/auth.ts";
const output=process.argv[2];
if(!output)throw Error("Informe uma pasta privada fora do repositório.");
const dir=resolve(output);
if(dir===process.cwd()||dir.startsWith(process.cwd()+"/"))throw Error("Use uma pasta privada fora do repositório.");
mkdirSync(dir,{recursive:true,mode:0o700});
const {password,salt,password_hash}=await newCredential();
const email="desenvolvedor@loja62.com";
writeFileSync(resolve(dir,"owner.sql"),`INSERT INTO accounts(id,email,salt,password_hash,enabled,updated_at) VALUES ('u-desenvolvedor','${email}','${salt}','${password_hash}',1,${Date.now()});\n`,{mode:0o600,flag:"wx"});
writeFileSync(resolve(dir,"owner-access.json"),JSON.stringify({email,password})+"\n",{mode:0o600,flag:"wx"});
console.log("SQL de criação e credencial única gerados na pasta privada. Não publique esses arquivos.");
