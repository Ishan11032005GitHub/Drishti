const test=require('node:test'),assert=require('node:assert');
const {pruneAnswer}=require('../src/ai/answer-grounding.js');
test('prune keeps prose, drops nothing when no planet claims',()=>{const r=pruneAnswer('Honestly, this is a good phase for you. Stay patient with interviews. Prepare well.',{chart:{placements:{}}});assert.equal(r.kept,3);assert.equal(r.dropped,0)});
