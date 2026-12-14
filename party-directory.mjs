import { timingSafeEqual } from 'node:crypto';
const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
export function partyOptions(data){
 if(!data||typeof data!=='object'||Array.isArray(data))return null;
 const visibility=data.visibility??'invite';
 if(!['public','private','invite'].includes(visibility))return null;
 const name=typeof data.name==='string'?data.name.trim():'';
 if(name.length>60||((visibility!=='invite')&&!name))return null;
 const password=data.password??'';
 if(typeof password!=='string'||password.length>64||visibility==='private'&&password.length<6)return null;
 return {visibility,name,password:visibility==='private'?password:''};
}
export async function partyHash(password,salt){
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
}
export async function verifyPartyPassword(password,salt,hash){
 if(typeof password!=='string'||password.length<6||password.length>64||!/^[a-f0-9]{64}$/.test(hash))return false;
 const actual=await partyHash(password,salt);
 return timingSafeEqual(enc.encode(actual),enc.encode(hash));
}
export async function smallPartyBody(request){
 const reader=request.body?.getReader();
 if(!reader)return {};
 const parts=[];let size=0;
 try{
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return null}parts.push(value)}
 return JSON.parse(await new Blob(parts).text());
 }catch{return null}
}
