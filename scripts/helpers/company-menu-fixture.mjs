import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('../../backend/node_modules/typescript');
const layout=readFileSync('frontend/src/layouts/MainLayout.jsx','utf8');
const start=layout.indexOf('return applyPageMenuNames(['),end=layout.indexOf('\n  }, [',start),body=layout.slice(start,end);
const code=ts.transpileModule(`function blueprint(){${body}}`,{compilerOptions:{jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022}}).outputText;
// Execute the real MainLayout declaration, without reproducing a second menu.
export function actualCompanyMenuBlueprint(system=false,profile={}){
 const context={React:{createElement:()=>null},languageCode:'ko',isSystemAdminProfile:system,isSystemProfile:system,activeProfile:{entryType:system?'SYSTEM':'ORG',orgType:system?'SYSTEM':'MANUFACTURER',...profile},pendingApprovalCount:1,pendingEmployeeCount:1,missingSalesPriceCustomerCount:1,pendingOnboardingCount:1,getUiMessage:key=>key,applyPageMenuNames:items=>items,MENU_GROUP_KEYS:new Proxy({},{get:(_,key)=>key})};
 for(const name of body.matchAll(/<([A-Z]\w*)/g))context[name[1]]=name[1];
 for(const name of body.matchAll(/isOpen:\s*(\w+)/g))context[name[1]]=false;
 return JSON.parse(JSON.stringify(vm.runInNewContext(`${code}; blueprint()`,context)));
}
