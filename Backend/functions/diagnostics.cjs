'use strict';
// Do not log error messages, stacks, HTTP bodies, headers, JWTs or user data.
const numeric=new Set([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,400,401,403,404,408,429,500,502,503,504]);
const named=new Set(['PERMISSION_DENIED','UNAUTHENTICATED','DEADLINE_EXCEEDED','UNAVAILABLE','INVALID_ARGUMENT','ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','invalid_grant','invalid_target','invalid_request','unauthorized_client','access_denied']);
function diagnostic(stage,error){
 const status=error?.response?.status??error?.status;
 const code=error?.code;const reason=error?.response?.data?.error;
 console.error('Kiro backend diagnostic',{stage,code:numeric.has(code)||named.has(code)?code:'unknown',httpStatus:numeric.has(status)?status:undefined,reason:named.has(reason)?reason:undefined});
}
module.exports={diagnostic};
