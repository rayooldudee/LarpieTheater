import {openMovies, officialAnimePrograms} from './public/program.js';
const titles = () => [
  ...openMovies.map(({sources,credit,catalogId,...film})=>({...film, tmdb:catalogId, feature:'Open cinema'})),
  ...officialAnimePrograms().map(({episodes,provider,audio,...series})=>({...series,episode:[],officialOnly:true}))
];
const result = items => ({items,more:false,source:'curated'});
const match = (item,id) => item.id===id || item.tmdb===id;
export function curatedCatalog(url) {
  const p=url.searchParams, path=url.pathname.split('/').slice(3);
  const list=titles();
  if (p.get('page') && p.get('page')!=='1') return result([]);
  if (url.pathname==='/api/titles') {
    const q=p.get('q')?.trim().toLocaleLowerCase();
    return q ? result(list.filter(item=>item.title.toLocaleLowerCase().includes(q))) : null;
  }
  if (path[0]==='browse') {
    const mode=p.get('mode') || 'popular';
    // No fallback for date-specific feeds or filters requiring live provider/credit data.
    if (!['popular','az','films'].includes(mode) || ['from','to','rating','company','cast','crew','provider','status','kind'].some(k=>p.get(k))) return null;
    const q=(p.get('q')||'').toLocaleLowerCase(), letter=p.get('letter');
    const genres=(p.get('genre')||'').split(/[,|]/).filter(Boolean).map(Number);
    let items=list.filter(item=>item.type===p.get('type') && (!p.get('year') || item.year===p.get('year')) &&
      (!p.get('language') || item.language===p.get('language')) &&
      (!q || item.title.toLocaleLowerCase().includes(q)) && (!letter || item.title[0].toUpperCase()===letter) &&
      (!genres.length || genres[p.get('genre').includes('|')?'some':'every'](g=>item.genres?.includes(g))));
    if (p.get('sort')==='rated'||p.get('sort')==='votes') return null;
    if(p.get('sort')==='alpha'||letter) items.sort((a,b)=>a.title.localeCompare(b.title));
    if(p.get('sort')==='newest') items.sort((a,b)=>(b.year||'').localeCompare(a.year||''));
    if(p.get('sort')==='oldest') items.sort((a,b)=>(a.year||'').localeCompare(b.year||''));
    return result(items);
  }
  if (path[0]==='genre') return result(list.filter(item=>item.type===p.get('type')&&item.genres?.includes(Number(p.get('id')))));
  if (path[0]==='find' && path[1]==='movie') {const film=list.find(item=>match(item,path[2]));return film ? {id:film.tmdb}:null;}
  if (path[0]==='recommendations' || path[0]==='detail') {
    const item=list.find(i=>i.type===path[1]&&match(i,path[2]));if(!item)return null;
    const related=list.filter(i=>i.type===item.type&&i.id!==item.id).sort((a,b)=>{
      const score=i=>i.genres.filter(g=>item.genres.includes(g)).length;
      return score(b)-score(a);
    });
    if(path[0]==='recommendations')return result(related);
    return {...item,id:item.tmdb,cast:[],directors:[],recommendations:related,photos:[],reviews:[],providers:[],source:'curated'};
  }
  return null;
}
