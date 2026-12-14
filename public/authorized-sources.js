import {matchingSources} from './source-registry.js';
// Maintainer-managed only. Add media that you own or have permission to stream.
// One entry per title/episode and rendition; never use catalog metadata as proof of rights.
// { type:'movie', id:'TMDB_OR_IMDB_ID', label:'My licensed CDN · 1080p',
//   url:'https://YOUR_AUTHORIZED_CDN/movie.mp4', rights:'License or ownership reference',
//   timeline:'verified-cut-id' }
// For TV set type:'tv', id:'TMDB_ID', episode:[season,episode].
// For adaptive manifests, use a browser-supported native HLS source; no DRM bypass.
export const authorizedEntries=Object.freeze([]);
const movieId=/^(?:tt\d{1,12}|[1-9]\d{0,11})$/;
const tvId=/^[1-9]\d{0,11}$/;
export function validateSources(entries){
 const seen=new Set(), valid=[];
 for(const row of entries){
  if(!row||!['movie','tv'].includes(row.type)||!(row.type==='tv'?tvId:movieId).test(row.id||''))continue;
  if(row.type==='tv'&&(!Array.isArray(row.episode)||row.episode.length!==2||!Number.isInteger(row.episode[0])||row.episode[0]<0||row.episode[0]>10000||!Number.isInteger(row.episode[1])||row.episode[1]<1||row.episode[1]>10000))continue;
  if(typeof row.label!=='string'||!row.label.trim()||typeof row.rights!=='string'||!row.rights.trim())continue;
  let url;try{url=new URL(row.url)}catch{continue}
  if(url.protocol!=='https:'||url.username||url.password||url.hash)continue;
  const key=[row.type,row.id,...(row.type==='tv'?row.episode:[]),url.href].join('|');
  if(seen.has(key))continue;seen.add(key);
  valid.push(Object.freeze({...row,url:url.href,label:row.label.trim(),timeline:typeof row.timeline==='string'&&row.timeline.trim()?row.timeline.trim():null}));
 }
 return valid;
}
const sources=validateSources(authorizedEntries);
export const authorizedMediaOrigins=Object.freeze([...new Set(sources.map(s=>new URL(s.url).origin))]);
let managed=[];
export function setManagedSources(entries){managed=Array.isArray(entries)?entries:[]}
export function managedSources(item){return matchingSources(managed,item)}
export function providerWebsites(){return managed.filter(row=>row.kind==='link'&&row.type==='site')}
export function authorizedSources(item,entries=sources){
 if(!item)return [];
 const ids=[item.id,item.tmdb,item.catalogId].map(String);
 const episode=item.episode?.length?item.episode:[1,1];
 return entries.filter(s=>s.type===item.type&&ids.includes(s.id)&&(s.type==='movie'||s.episode.join('/')===episode.join('/')));
}
