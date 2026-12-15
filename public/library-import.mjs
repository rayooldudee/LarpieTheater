// Parse the user's exported CSV locally. No remote account access.
export function parseLetterboxd(text,mode){
  if(!['watched','want','ratings'].includes(mode))throw Error('Choose an import type.');
  if(typeof text!=='string'||text.length>2_000_000)throw Error('CSV is too large.');
  const rows=[];let row=[],field='',quoted=false,closed=false;
  const push=()=>{row.push(field);field='';closed=false;};
  const line=()=>{push();if(row.some(v=>v.trim()))rows.push(row);row=[];};
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
    if(c===','){push();continue;}
    if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue;}
    if(closed)throw Error('Malformed CSV after quoted field.');
    if(c==='"'){if(field)throw Error('Malformed CSV quote.');quoted=true;}else field+=c;
  }
  if(quoted)throw Error('Unclosed CSV quote.');
  if(row.length||field||closed)line();
  const header=(rows.shift()||[]).map(v=>v.trim().toLowerCase());
  const title=header.indexOf('name')>=0?header.indexOf('name'):header.indexOf('title'),year=header.indexOf('year'),rating=header.indexOf('rating');
  if(title<0||year<0||mode==='ratings'&&rating<0)throw Error('Expected Letterboxd Name/Title and Year columns'+(mode==='ratings'?' plus Rating.':'.'));
  const seen=new Set(),items=[];let skipped=0;
  for(const r of rows){
    const name=r[title]?.trim(),y=r[year]?.trim(),value=Number(r[rating]);
    if(!name||name.length>160||!/^\d{4}$/.test(y)||mode==='ratings'&&(!Number.isFinite(value)||value<.5||value>5||!Number.isInteger(value*2))){skipped++;continue;}
    const key=name.toLowerCase()+'\0'+y;if(seen.has(key)){skipped++;continue;}seen.add(key);
    items.push({title:name,year:y,state:mode==='want'?'want':'watched',rating:mode==='ratings'?value*2:null});
  }
  if(items.length>500)throw Error('Split CSV into files with at most 500 unique valid titles.');
  return {items,skipped};
}
const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
export function exactMovieMatch(row,items){
 const matches=[...new Map(items.filter(i=>i.type==='movie'&&/^\d{1,12}$/.test(i.tmdb||'')&&String(i.year)===row.year&&[i.title,i.originalTitle].some(t=>norm(t)===norm(row.title))).map(i=>[i.tmdb,i])).values()];
 return matches.length===1?matches[0]:null;
}
export function calendarFile(rows,now=new Date(),reminder=false){
 const esc=s=>String(s).replaceAll('\\','\\\\').replace(/\r\n?|\n/g,'\\n').replaceAll(';','\\;').replaceAll(',','\\,');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Larpie//Release Calendar//EN','CALSCALE:GREGORIAN'];
 const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
 for(const {item,date,episode,season} of rows){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{1,12}$/.test(item.tmdb||item.id||''))continue;
  const id=item.tmdb||item.id;
  lines.push('BEGIN:VEVENT','UID:'+item.type+'-'+id+(episode?'-'+episode.season+'-'+episode.number:season?'-season-'+season:'')+'-'+date+'@larpie','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+date.replaceAll('-',''),'SUMMARY:'+esc(item.title+(episode?' S'+episode.season+' E'+episode.number:season?' Season '+season:'')),'DESCRIPTION:Listed release date from TMDB. Dates may change.');
  if(reminder)lines.push('BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-P1D','DESCRIPTION:Upcoming Larpie release','END:VALARM');
  lines.push('END:VEVENT');
 }
 lines.push('END:VCALENDAR');
 // RFC 5545 folding: limit physical lines to 75 octets, continuation starts with space.
 const enc=new TextEncoder();
 return lines.map(line=>{let out='',part='',size=0;for(const c of line){const n=enc.encode(c).length;if(size+n>75){out+=part+'\r\n';part=' ';size=1;}part+=c;size+=n;}return out+part;}).join('\r\n')+'\r\n';
}
