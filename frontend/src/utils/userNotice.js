import {getCurrentLanguageCode} from './appLanguage';
import {explainNotice} from './noticeReason.mjs';

export function explainUserNotice(error,message,language){
 return explainNotice(error,message,language||getCurrentLanguageCode());
}
