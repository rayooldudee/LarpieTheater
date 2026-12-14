import test from 'node:test';
import assert from 'node:assert/strict';
import {filterParties} from '../public/ui/party-search.js';
test('case-insensitive host, owner and party name return the same entry; no duplicates',()=>{
 const rooms=[{id:'a',name:'Movie Night',host:'Ray',owner:'Alice'},{id:'b',name:'Anime Night',host:'Bob'}];
 for(const q of ['@ray','  MOVIE  ','alice'])assert.deepEqual(filterParties(rooms,q).map(r=>r.id),['a']);
 assert.equal(filterParties(rooms,'night').length,2);assert.equal(filterParties(rooms,'missing').length,0);
 assert.equal(filterParties(rooms,'').length,2);
});
