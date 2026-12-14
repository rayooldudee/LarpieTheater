// The hero only shows a short excerpt; full synopses live in title details.
export function spotlightDwell(item){
 const words=String(item?.overview||'').trim().split(/\s+/).filter(Boolean).length;
 return Math.max(5000,Math.min(7000,4800+Math.min(words,28)*80));
}
