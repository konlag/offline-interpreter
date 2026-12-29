import {Capacitor,registerPlugin} from '@capacitor/core';
const storage=registerPlugin('ConversationStorage');

export async function saveTranscript(file) {
 if(Capacitor.isNativePlatform())return storage.save(file);
 // Browser preview: normal download; the browser controls its destination.
 const url=URL.createObjectURL(new Blob([file.text],{type:'text/plain;charset=utf-8'}));
 try {
  const link=document.createElement('a');
  link.href=url;link.download=file.name;
  document.body.append(link);
  try{link.click();}finally{link.remove();}
  return {name:file.name};
 }finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
