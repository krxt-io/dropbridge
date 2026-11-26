import {test} from 'node:test';
import assert from 'node:assert/strict';
import {protectNote,unlockNote} from '../../public/password-note.js';
const password='test-only-long-passphrase';
test('password note round trip preserves text and uses fresh randomness',async()=>{
  const text='Hello 🌍\n<script>alert("not executable")</script>\n  spacing\t';
  const first=await protectNote(text,password), second=await protectNote(text,password);
  assert.notEqual(first,second);assert.equal(await unlockNote(first,password),text);
  await assert.rejects(unlockNote(first,'wrong-password'),/Wrong password/);
  const tampered=first.slice(0,55)+(first[55]==='A'?'B':'A')+first.slice(56);
  await assert.rejects(unlockNote(tampered,password),/Wrong password/);
});
test('size bounds and invalid note payloads are enforced',async()=>{
  const text='🌍'.repeat(6000);assert.equal(await unlockNote(await protectNote(text,password),password),text);
  await assert.rejects(protectNote(text+'x',password),/24,000/);
  await assert.rejects(protectNote('hello','short'),/10 and 256/);
  await assert.rejects(unlockNote('bad',password),/invalid/);
  await assert.rejects(protectNote('  ',password));
});
