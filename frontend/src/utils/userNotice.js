import {getCurrentLanguageCode} from './appLanguage';
import {explainNotice} from './noticeReason.mjs';

export function explainUserNotice(error,message,language,options){
 return explainNotice(error,message,language||getCurrentLanguageCode(),options);
}
