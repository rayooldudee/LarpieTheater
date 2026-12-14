import test from 'node:test';
import assert from 'node:assert/strict';
import {partyOptions,partyHash,verifyPartyPassword,smallPartyBody} from '../party-directory.mjs';
test('legacy creates stay invite-only; listed parties require names and private passwords',()=>{
 assert.deepEqual(partyOptions({}),{visibility:'invite',name:'',password:''});
 assert.equal(partyOptions({name:'Test',visibility:'private',password:'123'}),null);
 assert.equal(partyOptions({visibility:'public'}),null);
 assert.equal(partyOptions({visibility:'secret',name:'Test'}),null);
 assert.equal(partyOptions({visibility:'public',name:' Test ',password:'ignored'}).password,'');
 assert.equal(partyOptions({visibility:'private',name:'Test',password:'movie123'}).password,'movie123');
});
test('salted passwords are verified and wrong codes rejected',async()=>{
 const hash=await partyHash('movie123','salt-a');
 assert.notEqual(hash,await partyHash('movie123','salt-b'));
 assert.equal(await verifyPartyPassword('movie123','salt-a',hash),true);
 assert.equal(await verifyPartyPassword('wrong123','salt-a',hash),false);
 assert.equal(await verifyPartyPassword('movie123','salt-a',''),false);
});
test('party request body is bounded',async()=>{
 assert.equal(await smallPartyBody(new Request('https://test',{method:'POST',body:'x'.repeat(2049)})),null);
 assert.deepEqual(await smallPartyBody(new Request('https://test',{method:'POST',body:'{}'})),{});
});
