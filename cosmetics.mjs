import { DECORATIONS, COSMETIC_DEFAULTS, validCosmetics, normalizeCosmetics } from './public/holiday-catalog.mjs';
// Separate additive table: old Workers can roll back without modifying profile rows.
export const cosmeticsSchema = `CREATE TABLE IF NOT EXISTS holiday_cosmetics (
 name TEXT PRIMARY KEY, decoration TEXT NOT NULL, frame TEXT NOT NULL, effect TEXT NOT NULL, enabled INTEGER NOT NULL
);`;
const decode = row => normalizeCosmetics({avatarDecoration:row.decoration,avatarFrame:row.frame,profileEffect:row.effect,holidayDecorEnabled:row.enabled===1});
export function getCosmetics(sql,name) {
 let row=sql.exec('SELECT decoration, frame, effect, enabled FROM holiday_cosmetics WHERE name=?',name).toArray()[0];
 if(!row){
   // Cryptographic entropy, selected once; INSERT OR IGNORE also handles overlapping requests.
   const choice=DECORATIONS[crypto.getRandomValues(new Uint32Array(1))[0]%DECORATIONS.length].id;
   sql.exec('INSERT OR IGNORE INTO holiday_cosmetics (name,decoration,frame,effect,enabled) VALUES (?,?,?,?,?)',name,choice,'none','none',1);
   row=sql.exec('SELECT decoration, frame, effect, enabled FROM holiday_cosmetics WHERE name=?',name).toArray()[0];
 }
 return row?decode(row):{...COSMETIC_DEFAULTS};
}
export function updateCosmetics(sql,name,patch) {
 const current=getCosmetics(sql,name), next={...current};
 for(const key of Object.keys(COSMETIC_DEFAULTS))if(Object.hasOwn(patch,key))next[key]=patch[key];
 if(!validCosmetics(next))return null;
 sql.exec('UPDATE holiday_cosmetics SET decoration=?,frame=?,effect=?,enabled=? WHERE name=?',next.avatarDecoration,next.avatarFrame,next.profileEffect,Number(next.holidayDecorEnabled),name);
 return next;
}

export function visibleCosmetics(sql,name,viewer) {
 const c=getCosmetics(sql,name);
 return viewer===name||c.holidayDecorEnabled?c:{...COSMETIC_DEFAULTS,holidayDecorEnabled:false};
}
