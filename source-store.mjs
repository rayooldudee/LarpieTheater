import {normalizeSource,sourceLimit,sourceOwner,orderedSources,publicSources} from './public/source-registry.js';
export const sourceSchema=`CREATE TABLE IF NOT EXISTS managed_sources (key TEXT PRIMARY KEY, value TEXT NOT NULL)`;
const response=(data,status=200)=>Response.json(data,{status});
export function readSources(sql){
 return orderedSources(sql.exec('SELECT key,value FROM managed_sources').toArray().flatMap(row=>{
  try{const source=normalizeSource(JSON.parse(row.value));return source?[{...source,key:row.key}]:[]}catch{return []}
 }));
}
export function sourceAction(sql,owner,user,method,input,siteOrigin){
 if(!sourceOwner(owner,user))return response({error:'Source Manager is restricted to the configured owner.'},403);
 if(method==='GET')return response({sources:readSources(sql)});
 if(method!=='POST'||!input||typeof input!=='object')return response({error:'Invalid source request.'},400);
 if(input.action==='delete'){
  if(!/^[a-f0-9]{32}$/.test(input.key||''))return response({error:'Invalid source ID.'},400);
  sql.exec('DELETE FROM managed_sources WHERE key=?',input.key);
 }else if(input.action==='save'){
  const source=normalizeSource(input.source);
  if(!source||new URL(source.url).origin===siteOrigin)return response({error:'Enter a valid public HTTPS source, title/episode, priority and permission reference. Do not include credentials or signed URLs.'},400);
  let key=input.key;
  if(key!=null&&(!/^[a-f0-9]{32}$/.test(key)||!sql.exec('SELECT key FROM managed_sources WHERE key=?',key).toArray().length))return response({error:'Source not found.'},404);
  if(!key){
   if(readSources(sql).length>=sourceLimit)return response({error:'Source limit reached.'},409);
   key=crypto.randomUUID().replaceAll('-','');
  }
  sql.exec('INSERT INTO managed_sources (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(source));
 }else return response({error:'Unknown source action.'},400);
 return response({sources:readSources(sql)});
}
export function visibleSources(sql){return publicSources(readSources(sql))}
