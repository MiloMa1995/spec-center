import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {contract} from '../src/spec-service.mjs';
import {validate} from '../src/validator.mjs';
import {publishLint} from '../src/publish-lint.mjs';
for(const draft of [contract.example,contract.example_v3])assert.equal(validate(draft,contract).ok,true);
assert.deepEqual(publishLint(contract.example),[]);
assert.equal(createHash('sha256').update(contract.vague_words.join('|')).digest('hex'),'a9112665e0426b9b460a806f6b86140063a658bb4daf8d966fe000bbd563d304');
console.log('contract lint: PASS');
