import {spawnSync} from 'node:child_process';
const result=spawnSync(process.execPath,['scripts/expense-editor-browser.test.mjs','--bulk-only'],{stdio:'inherit',windowsHide:true});
if(result.error)throw result.error;
process.exitCode=result.status??1;
