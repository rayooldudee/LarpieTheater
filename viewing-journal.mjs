// Owner-only journal and collections. Existing Larpie library and playback tables are read, never overwritten.
export const journalSchema=`
 CREATE TABLE IF NOT EXISTS larp_journal (name TEXT NOT NULL,title_key TEXT NOT NULL,note TEXT NOT NULL,watched_date TEXT NOT NULL,changed INTEGER NOT NULL, PRIMARY KEY(name,title_key));
 CREATE TABLE IF NOT EXISTS larp_custom_list (name TEXT NOT NULL,id TEXT NOT NULL,label TEXT NOT NULL,keys_json TEXT NOT NULL,changed INTEGER NOT NULL,PRIMARY KEY(name,id));
 CREATE TABLE IF NOT EXISTS larp_import_record (name TEXT NOT NULL,title_key TEXT NOT NULL,source TEXT NOT NULL,imported INTEGER NOT NULL,PRIMARY KEY(name,title_key));
`;
const json=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'private, no-store'}});
const keyPattern=/^(movie|tv):(tt)?\d{1,12}$/;
function validDate(v){if(v==='')return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v&&v<=new Date().toISOString().slice(0,10)}
function snapshot(sql,name){
 const notes=sql.exec('SELECT title_key,note,watched_date,changed FROM larp_journal WHERE name=? ORDER BY changed DESC LIMIT 500',name).toArray();
 const lists=sql.exec('SELECT id,label,keys_json FROM larp_custom_list WHERE name=? ORDER BY changed DESC LIMIT 20',name).toArray().map(r=>({id:r.id,label:r.label,keys:JSON.parse(r.keys_json)}));
 const history=sql.exec(`SELECT p.title_key,p.season,p.episode,p.stamp,p.duration,l.item
   FROM larp_playback p LEFT JOIN larp_log l ON l.name=p.name AND l.title_key=p.title_key
   WHERE p.name=? AND p.complete=1 ORDER BY p.stamp DESC LIMIT 100`,name).toArray().map(r=>({...r,item:r.item?JSON.parse(r.item):null}));
 const imports=sql.exec('SELECT title_key,source,imported FROM larp_import_record WHERE name=? ORDER BY imported DESC LIMIT 500',name).toArray();
 return json({notes,lists,history,imports});
}
export function journal(sql,name,data){
 const key=data.titleKey;
 if(data.action==='read')return snapshot(sql,name);
 if(data.action==='note'){
  if(!keyPattern.test(key||'')||typeof data.note!=='string'||data.note.length>1500||!validDate(data.date))return json({error:'Choose a saved title, a valid past date and a note under 1,500 characters.'},400);
  if(!sql.exec('SELECT 1 FROM larp_log WHERE name=? AND title_key=?',name,key).toArray().length)return json({error:'Save this title to your library first.'},404);
  if(!data.note.trim()&&!data.date)sql.exec('DELETE FROM larp_journal WHERE name=? AND title_key=?',name,key);
  else sql.exec('INSERT OR REPLACE INTO larp_journal VALUES (?,?,?,?,?)',name,key,data.note.trim(),data.date,Date.now());
 }else if(data.action==='delete-note'){
  if(!keyPattern.test(key||''))return json({error:'Invalid title.'},400);
  sql.exec('DELETE FROM larp_journal WHERE name=? AND title_key=?',name,key);
 }else if(data.action==='collection'){
  const label=typeof data.label==='string'?data.label.trim():'';
  if(!label||label.length>60||!Array.isArray(data.keys)||data.keys.length>100||data.keys.some(k=>typeof k!=='string'||!keyPattern.test(k)))return json({error:'Choose a collection name and up to 100 saved titles.'},400);
  let listId=data.id;
  if(listId){
   if(typeof listId!=='string'||!/^[0-9a-f-]{36}$/.test(listId)||!sql.exec('SELECT 1 FROM larp_custom_list WHERE name=? AND id=?',name,listId).toArray().length)return json({error:'Collection not found.'},404);
  }else{if(sql.exec('SELECT count(*) AS n FROM larp_custom_list WHERE name=?',name).toArray()[0].n>=20)return json({error:'Limit of 20 collections reached.'},409);listId=crypto.randomUUID()}
  const keys=[...new Set(data.keys)].filter(k=>sql.exec('SELECT 1 FROM larp_log WHERE name=? AND title_key=?',name,k).toArray().length);
  sql.exec('INSERT OR REPLACE INTO larp_custom_list VALUES (?,?,?,?,?)',name,listId,label,JSON.stringify(keys),Date.now());
 }else if(data.action==='delete-collection'){
  if(typeof data.id!=='string'||!/^[0-9a-f-]{36}$/.test(data.id))return json({error:'Invalid collection.'},400);
  sql.exec('DELETE FROM larp_custom_list WHERE name=? AND id=?',name,data.id);
 }else return json({error:'Unknown journal action.'},400);
 return snapshot(sql,name);
}
