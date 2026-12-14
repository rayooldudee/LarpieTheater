// Readable dwell time based on the synopsis, bounded for predictable browsing.
export function spotlightDwell(item){
 const words=String(item?.overview||'').trim().split(/\s+/).filter(Boolean).length;
 return Math.max(9500,Math.min(18000,3500+words*270));
}
