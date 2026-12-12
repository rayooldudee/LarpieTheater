import test from 'node:test';
import assert from 'node:assert/strict';
import { media } from '../media.mjs';
test('person credits include acting, directing and creation even when artwork is missing', async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({name:'Test credit',combined_credits:{
    cast:[{id:4,media_type:'movie',title:'Film',poster_path:null},{id:4,media_type:'movie',title:'Film'}],
    crew:[{id:5,media_type:'tv',name:'Series',job:'Director'},{id:6,media_type:'tv',name:'Creation',job:'Creator'}]
  },images:{profiles:[]}});
  try {
    const result=await media(new URL('https://example.test/api/media/person/99'),'fixture');
    assert.equal(result.credits.find(g=>g.label==='Acting').items.length,1);
    assert.equal(result.credits.find(g=>g.label==='Directing').items[0].id,'5');
    assert.equal(result.credits.find(g=>g.label==='Writing & creation').items[0].id,'6');
    assert.equal(result.items.length,3);
  } finally {globalThis.fetch=original;}
});
