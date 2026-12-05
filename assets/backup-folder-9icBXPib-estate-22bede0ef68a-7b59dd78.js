import{n as e,t}from"./idb-Bw8Vz8T8-estate-22bede0ef68a-06421820.js";import{N as n}from"./storage-DWLAH0yr-estate-22bede0ef68a-bef7fee9.js";import{o as r}from"./estate-integrity-DSAoa-Dz.js";var i=`ayaka-backup-folder`,a=`handle`,o=5,s=`ayaka_backup_folder`,c=`kamisato-estate-latest.json`,l=`kamisato-estate-`;function u(){let e=globalThis;return typeof e.showDirectoryPicker==`function`?e.showDirectoryPicker:null}function d(){try{let e=globalThis.navigator?.storage;return e&&typeof e.getDirectory==`function`?()=>e.getDirectory():null}catch{return null}}function f(){return u()!==null&&d()!==null}var p=t(i,1,e=>{e.objectStoreNames.contains(`handle`)||e.createObjectStore(a)});async function m(t=p){try{return await e(t,`handle`,`readonly`,e=>e.get(`folder`))??null}catch{return null}}async function h(t,n=p){try{return await e(n,a,`readwrite`,e=>e.put(t,`folder`))!==null}catch{return!1}}async function g(e=u(),t=h){if(!e)return null;try{let n=await e({id:`kamisato-backups`,mode:`readwrite`,startIn:`documents`});return await t(n)?n:null}catch{return null}}async function _(e,t=!0){try{let n={mode:`readwrite`};return!e.queryPermission||await e.queryPermission(n)===`granted`?!0:!t||!e.requestPermission?!1:await e.requestPermission(n)===`granted`}catch{return!1}}function v(e){return l+new Date(e).toISOString().slice(0,23).replace(/:/g,'-')+'-000000.json'}var y=/^kamisato-estate-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(?:\.\d{3}-\d{6}(?:-[a-f0-9]{32})?)?\.json$/;async function b(e,t,n){
 const handle=await e.getFileHandle(t,{create:true});
 const stream=await handle.createWritable();
 try{await stream.write(n);await stream.close()}catch(error){try{await stream.abort()}catch{}throw error}
 if(await(await handle.getFile()).text()!==n)throw Error('backup read-back mismatch');
}
async function x(e,t,n=5){
 const run=async()=>{
  const base=v(t.at);let name,start=0;const stem=base.slice(0,-11);
  for await(const existing of e.keys()){const match=existing.startsWith(stem)&&existing.slice(stem.length).match(/^(\d{6})(?:-[a-f0-9]{32})?\.json$/);if(match)start=Math.max(start,Number(match[1])+1)}
  if(start>=1000000)throw Error('backup name space exhausted');
  for(let index=start;index<1000000;index++){
   const random=new Uint8Array(16);globalThis.crypto.getRandomValues(random);
   const nonce=Array.from(random,value=>value.toString(16).padStart(2,'0')).join('');
   name=base.replace(/-000000\.json$/, '-'+String(index).padStart(6,'0')+'-'+nonce+'.json');
   try{await e.getFileHandle(name)}catch(error){if(error?.name==='NotFoundError')break;throw error}
   if(index===999999)throw Error('backup name space exhausted');
  }
  try{await b(e,name,t.text)}catch(error){try{await e.removeEntry(name)}catch{}throw error}
  const names=[];for await(const entry of e.keys())if(y.test(entry)){try{const file=await(await e.getFileHandle(entry)).getFile();if(file.size>0)names.push(entry)}catch(error){if(error?.name!=='NotFoundError')throw error}}
  const sortKey=value=>value.replace(/(T\d{2}-\d{2}-\d{2})\.json$/, '$1.000-000000.json');
  names.sort((a,b)=>sortKey(a)<sortKey(b)?-1:sortKey(a)>sortKey(b)?1:0);
  for(const entry of names.slice(0,Math.max(0,names.length-n))){try{await e.removeEntry(entry)}catch(error){if(error?.name!=='NotFoundError')throw error}}
  return name;
 };
 const locked=()=>globalThis.navigator?.locks?.request?globalThis.navigator.locks.request('ayaka-backup-folder-write',run):run();
 const pending=(x.pending??Promise.resolve()).catch(()=>{}).then(locked);x.pending=pending;return pending;
}
function S(){try{let e=globalThis.localStorage?.getItem(s);if(!e)return null;let t=JSON.parse(e);return t&&typeof t.at==`string`&&typeof t.ok==`boolean`?t:null}catch{return null}}var C=null;function w(e){C=e}function T(e){let t=JSON.stringify(e),r=!1;try{globalThis.localStorage?.setItem(s,t),r=!!globalThis.localStorage}catch{r=!1}return n(`local`,s,t,r),C?.(e),e}async function E(e,t=d()){if(!t)return!1;try{return await b(await t(),c,e.text),!0}catch{return!1}}async function D(e,t={}){await E(e,t.opfs===void 0?d():t.opfs);let n=await(t.loadHandle??(()=>m()))();if(!n)return null;let r=new Date().toISOString();if(!await _(n,t.ask??!0))return T({at:r,ok:!1,folder:n.name,error:`permission denied`});try{let t=await x(n,e);return T({at:r,ok:!0,folder:n.name,file:t})}catch(e){let t=e instanceof Error&&e.name?e.name:`write failed`;return T({at:r,ok:!1,folder:n.name,error:t})}}async function O(e=d()){if(!e)return null;try{let t=await(await(await e()).getFileHandle(c)).getFile();return typeof t.lastModified==`number`?t.lastModified:null}catch{return null}}async function k(e=d()){if(!e)return{ok:!1,reason:`no copy`};let t;try{t=await(await(await e()).getFileHandle(c)).getFile().then(e=>e.text())}catch{return{ok:!1,reason:`no copy`}}let n;try{n=JSON.parse(t)}catch{return{ok:!1,reason:`that file is not valid JSON`}}return await r(n)===`mismatch`?{ok:!1,reason:`integrity mismatch`}:{ok:!0,raw:n}}export{i as FOLDER_DB,o as FOLDER_KEEP,l as FOLDER_PREFIX,s as FOLDER_STATUS_KEY,a as FOLDER_STORE,c as OPFS_FILE,g as chooseFolder,_ as ensurePermission,v as folderFileName,f as folderSupported,m as loadFolderHandle,D as mirrorBackup,E as mirrorToOpfs,O as opfsCopyAt,S as readFolderStatus,k as readOpfsCopy,w as watchFolderStatus,x as writeGeneration};