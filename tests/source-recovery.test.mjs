import test from 'node:test';
import assert from 'node:assert/strict';
import {nextUntriedSource,resumeForSource} from '../public/source-recovery.js';
import {validateSources,authorizedSources} from '../public/authorized-sources.js';
test('bounded next source wraps once and stops when exhausted',()=>{
 assert.equal(nextUntriedSource(3,2,new Set([2])),0);
 assert.equal(nextUntriedSource(3,0,new Set([2,0])),1);
 assert.equal(nextUntriedSource(3,1,new Set([0,1,2])),-1);
 assert.equal(nextUntriedSource(1,0,new Set([0])),-1);
});
test('new sources preserve position only for a verified common cut',()=>{
 assert.equal(resumeForSource({rights:'license',timeline:'cut-a'},{rights:'license',timeline:'cut-a'},42),42);
 assert.equal(resumeForSource({rights:'license',timeline:'cut-a'},{rights:'license',timeline:'cut-b'},42),0);
 assert.equal(resumeForSource({url:'a'},{url:'b'},42),42);
});
test('configured sources require rights declaration, HTTPS, exact title and episode',()=>{
 const base={type:'tv',id:'123',episode:[1,2],label:'Licensed mirror',rights:'Owner supplied',url:'https://cdn.example.com/episode.mp4',timeline:'cut'};
 const valid=validateSources([base,base,{...base,rights:''},{...base,url:'http://cdn.example.com/episode.mp4'},{...base,episode:[1,0]},{...base,url:'https://user:pass@cdn.example.com/episode.mp4'}]);
 assert.equal(valid.length,1);
 assert.equal(authorizedSources({type:'tv',id:'123',episode:[1,2]},valid).length,1);
 assert.equal(authorizedSources({type:'tv',id:'123',episode:[1,3]},valid).length,0);
 assert.equal(authorizedSources({type:'movie',id:'123'},valid).length,0);
});
