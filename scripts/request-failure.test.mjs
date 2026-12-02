import test from 'node:test';
import assert from 'node:assert/strict';
import {isDefinitiveRequestError} from '../frontend/src/utils/requestFailure.mjs';

test('mutation retries retain uncertain results but may replace rejected input',()=>{
 for(const status of [400,401,403,404,409,410,422,429])assert.equal(isDefinitiveRequestError({status}),true,String(status));
 for(const status of [408,499,500,502,503,504,undefined,null,0,'409'])assert.equal(isDefinitiveRequestError({status}),false,String(status));
 assert.equal(isDefinitiveRequestError(new DOMException('cancelled','AbortError')),false);
 assert.equal(isDefinitiveRequestError(TypeError('network unavailable')),false);
});
