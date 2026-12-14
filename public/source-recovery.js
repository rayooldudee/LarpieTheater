// Bounded recovery; never retries the same failed source in one automatic cycle.
export function nextUntriedSource(count,current,failed){
 for(let offset=1;offset<count;offset++){
  const index=(current+offset)%count;
  if(!failed.has(index))return index;
 }
 return -1;
}
export function resumeForSource(previous,next,position){
 if(!Number.isFinite(position)||position<=0)return 0;
 // Existing open-film renditions retain their legacy solo behavior; new providers
 // must declare the same verified timeline to inherit the previous position.
 if(previous===next||(!previous?.rights&&!next?.rights)||(previous?.timeline&&previous.timeline===next?.timeline))return position;
 return 0;
}
