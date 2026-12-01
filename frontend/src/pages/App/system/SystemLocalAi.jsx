import React from 'react';
import AppPageContainer from '../../../components/AppPageContainer';
import LocalAiSettings from '../../../components/LocalAiSettings';
import {useLanguage} from '../../../context/LanguageContext';
export default function SystemLocalAi(){
 const {languageCode}=useLanguage();
 const title=languageCode==='ko'?'로컬 AI 연결':languageCode==='vi'?'Kết nối AI nội bộ':'Local AI connection';
 return <AppPageContainer title={title}><LocalAiSettings languageCode={languageCode}/></AppPageContainer>;
}
