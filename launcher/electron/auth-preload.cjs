const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('StoryRadioDesktopAuth',Object.freeze({open:url=>ipcRenderer.invoke('sr-auth-open',url),cancel:()=>ipcRenderer.invoke('sr-auth-cancel')}));
