// These are real navigation entries with inherited permissions, not new grants.
const sharedAccess={
 '/my-feedback':{sourcePath:'/dashboard',roles:['ADMIN','OPERATOR','ACCOUNTANT','WORKER']},
 '/employee-system/feedback':{sourcePath:'/employee-system',roles:['ADMIN']},
};
export const companyMenuAccess=path=>{
 const value=String(path||'').replace(/\/+$/,'');
 return Object.entries(sharedAccess).find(([route])=>value===route||value.startsWith(route+'/'))?.[1]||null;
};
