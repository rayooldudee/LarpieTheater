// Search only the listed rooms returned by the authenticated directory.
export function filterParties(rooms,query){
 const q=String(query||'').trim().toLowerCase().replace(/^@/,'');
 return rooms.filter(room=>!q||[room.name,room.host,room.owner].some(value=>String(value||'').toLowerCase().includes(q)));
}
