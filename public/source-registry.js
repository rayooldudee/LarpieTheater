// Shared validation for the owner-managed source directory. No remote fetching.
export const sourceLimit=100;
export function sourceOwner(config,user){
 return typeof config==='string'&&/^[a-z0-9_]{3,24}$/.test(config)&&config===user;
}
export function normalizeSource(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const kind=input.kind;
 if(!['direct','embed','link'].includes(kind))return null;
 const label=typeof input.label==='string'?input.label.trim():'';
 const rights=typeof input.rights==='string'?input.rights.trim():'';
 if(!label||label.length>80||!rights||rights.length>240)return null;
 if(typeof input.url!=='string'||input.url.length>1800)return null;
 let url;try{url=new URL(input.url)}catch{return null}
 const host=url.hostname.toLowerCase();
 if(url.protocol!=='https:'||url.username||url.password||url.port||!host.includes('.')||!/[a-z]/.test(host)||host.startsWith('[')||/\.(localhost|local|internal|lan|home|test|invalid)$/.test(host)||host.endsWith('.'))return null;
 // Public URLs only. No account/session credentials or signed links in a public registry.
 for(const key of url.searchParams.keys())if(/token|secret|signature|credential|password|api[_-]?key|session|auth|^sig$|^key$|^jwt$|^expires$|^x-amz-/i.test(key))return null;
 if(kind!=='link'&&url.hash)return null;
 const type=input.type;
 if(type==='site'&&kind!=='link')return null;
 if(!['site','movie','tv'].includes(type))return null;
 const id=type==='site'?'':String(input.id||'');
 if(type==='movie'&&!/^(?:tt\d{1,12}|[1-9]\d{0,11})$/.test(id))return null;
 if(type==='tv'&&!/^[1-9]\d{0,11}$/.test(id))return null;
 let episode=[];
 if(type==='tv'){
  if(!Array.isArray(input.episode)||input.episode.length!==2)return null;
  episode=input.episode.map(Number);
  if(!Number.isInteger(episode[0])||episode[0]<0||episode[0]>10000||!Number.isInteger(episode[1])||episode[1]<1||episode[1]>10000)return null;
 }
 const priority=Number(input.priority);
 if(!Number.isInteger(priority)||priority<0||priority>999)return null;
 const timeline=kind==='direct'&&typeof input.timeline==='string'?input.timeline.trim().slice(0,100):'';
 return {kind,type,id,episode,label,url:url.href,rights,priority,timeline:timeline||null,enabled:input.enabled!==false};
}
export function orderedSources(rows){return [...rows].sort((a,b)=>a.priority-b.priority||a.key.localeCompare(b.key))}
export function publicSources(rows){
 return orderedSources(rows.filter(row=>row.enabled)).map(({rights,...row})=>({...row,rights:'Owner-configured'}));
}
export function sourceOrigins(rows,kind,siteOrigin){
 return [...new Set(rows.filter(row=>row.enabled!==false&&row.kind===kind).map(row=>new URL(row.url).origin).filter(origin=>origin!==siteOrigin))];
}
export function matchingSources(rows,item){
 if(!item)return [];
 const ids=[item.id,item.tmdb,item.catalogId].map(String);
 const ep=item.episode?.length?item.episode:[1,1];
 return rows.filter(row=>row.enabled!==false&&row.type===item.type&&ids.includes(row.id)&&(row.type!=='tv'||row.episode.join('/')===ep.join('/')));
}
