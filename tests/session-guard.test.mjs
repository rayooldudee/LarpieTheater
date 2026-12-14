import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesExpectedUser } from '../session-guard.mjs';
test('stale tab identity cannot match a different account or logged-out session',()=>{
 assert.equal(matchesExpectedUser('alice','bob'),false);
 assert.equal(matchesExpectedUser('alice',null),false);
 assert.equal(matchesExpectedUser('-','alice'),false);
 assert.equal(matchesExpectedUser('alice','alice'),true);
 assert.equal(matchesExpectedUser('-',null),true);
 assert.equal(matchesExpectedUser(null,'alice'),true); // compatibility with older clients
});
