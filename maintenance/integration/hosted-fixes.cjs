'use strict';
const crypto = require('node:crypto');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const pins = {
  'idb-Bw8Vz8T8.js': '6d269eb7328bacfe220ed21ec60127ca5a69957fc567b8c7e2a25c2e3e6c8cfb',
  'backup-ring-DwZ9mYTj.js': 'a18db2a46be96c85cc8a7f827f51185a25d4d2b3074f4347b0492586d4d7bd81',
  'backup-folder-9icBXPib.js': '3ec599bc130e9ab69bd15efa80cb85c0180c85033f832a1f92d0b23451b2fbde',
  'workspace-db-Bl_sbHub.js': '5af7442521555c5f2f1b155ef98c0e2a3790a5521bbef3ba3f91100344c85cb4',
  'room-DXBbTkzY.js': 'f86f8bf2633ef02835a25702aca31c5c1520fe12ceef0cd58b3ae28ac70e9ac7',
  'page-chrome-DSyclpxI.js': '3c433d1c8d243a1f67273c1654648a4641f4a0308807bb145e30a9b9e9971f43'
};
const relationSource = `export function relationCandidates(prop,ctx){
  if(prop.type!=='relation'||!prop.relationDbId)return[];
  const target=ctx.databases?.[prop.relationDbId];
  return target?target.rows.flatMap(id=>{const row=ctx.pages[id];return row&&row.deletedAt===null?[row]:[]}):[];
}
`;
const relationName = 'relation-candidates-' + sha(relationSource).slice(0, 12) + '.js';
function patchModules(original) {
  const next = new Map(), changes = [];
  for (const [name, pin] of Object.entries(pins)) {
    const code = original.get(name);
    if (typeof code !== 'string' || sha(code) !== pin) throw Error('Hosted module drift: ' + name);
    next.set(name, code);
  }
  function replace(name, old, replacement, label) {
    const code = next.get(name), at = code.indexOf(old);
    if (at < 0 || code.indexOf(old, at + 1) >= 0) throw Error('Missing/nonunique hosted anchor: ' + label);
    next.set(name, code.slice(0, at) + replacement + code.slice(at + old.length)); changes.push({ name, label });
  }
  function section(name, first, last) {
    const code = next.get(name), start = code.indexOf(first), end = code.indexOf(last, start);
    if (start < 0 || end < start || code.indexOf(first, start + 1) >= 0 || code.indexOf(last, end + 1) >= 0) throw Error('Hosted section drift: ' + name);
    return code.slice(start, end);
  }
  const idb = 'idb-Bw8Vz8T8.js', ring = 'backup-ring-DwZ9mYTj.js', folder = 'backup-folder-9icBXPib.js';
  replace(idb, section(idb, 'function n(e,t,n,r){', 'export{'),
    'function n(e,t,n,r){return Promise.resolve().then(e).then(e=>new Promise(i=>{if(!e){i(null);return}let a;try{a=e.transaction(t,n);let o,s=false,c=e=>{if(!s){s=true;i(e)}};a.oncomplete=()=>{try{c(o())}catch{c(null)}};a.onerror=()=>c(null);a.onabort=()=>c(null);o=r(a.objectStore(t))}catch{try{a?.abort()}catch{}i(null)}})).catch(()=>null)}',
    'abort queued transaction on factory throw; settle open rejection');
  next.set(ring, 'import{i as ayakaBackupHash}from"./estate-integrity-DSAoa-Dz.js";' + next.get(ring));
  replace(ring, section(ring, 'async function c(e){', 'async function l('),
    'async function c(e){try{return await ayakaBackupHash(e)}catch{return null}}', 'reuse existing async SHA256 with synchronous fallback');
  replace(ring, 'return n!=null&&n!==e.sha256?null:{at:e.at,bytes:e.bytes,sha256:e.sha256,text:t}',
    'return n==null||n!==e.sha256?null:{at:e.at,bytes:e.bytes,sha256:e.sha256,text:t}', 'reject unverifiable recovery snapshot');
  replace(folder, 'function v(e){return`${l}${e.slice(0,19).replace(/:/g,`-`)}.json`}',
    "function v(e){return l+new Date(e).toISOString().slice(0,23).replace(/:/g,'-')+'-000000.json'}", 'millisecond generation name');
  replace(folder, 'var y=/^kamisato-estate-\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}\\.json$/;',
    'var y=/^kamisato-estate-\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}(?:\\.\\d{3}-\\d{6}(?:-[a-f0-9]{32})?)?\\.json$/;', 'recognize legacy and unique generations');
  const folderFunctions = `async function b(e,t,n){
 const handle=await e.getFileHandle(t,{create:true});
 const stream=await handle.createWritable();
 try{await stream.write(n);await stream.close()}catch(error){try{await stream.abort()}catch{}throw error}
 if(await(await handle.getFile()).text()!==n)throw Error('backup read-back mismatch');
}
async function x(e,t,n=5){
 const run=async()=>{
  const base=v(t.at);let name,start=0;const stem=base.slice(0,-11);
  for await(const existing of e.keys()){const match=existing.startsWith(stem)&&existing.slice(stem.length).match(/^(\\d{6})(?:-[a-f0-9]{32})?\\.json$/);if(match)start=Math.max(start,Number(match[1])+1)}
  if(start>=1000000)throw Error('backup name space exhausted');
  for(let index=start;index<1000000;index++){
   const random=new Uint8Array(16);globalThis.crypto.getRandomValues(random);
   const nonce=Array.from(random,value=>value.toString(16).padStart(2,'0')).join('');
   name=base.replace(/-000000\\.json$/, '-'+String(index).padStart(6,'0')+'-'+nonce+'.json');
   try{await e.getFileHandle(name)}catch(error){if(error?.name==='NotFoundError')break;throw error}
   if(index===999999)throw Error('backup name space exhausted');
  }
  try{await b(e,name,t.text)}catch(error){try{await e.removeEntry(name)}catch{}throw error}
  const names=[];for await(const entry of e.keys())if(y.test(entry)){try{const file=await(await e.getFileHandle(entry)).getFile();if(file.size>0)names.push(entry)}catch(error){if(error?.name!=='NotFoundError')throw error}}
  const sortKey=value=>value.replace(/(T\\d{2}-\\d{2}-\\d{2})\\.json$/, '$1.000-000000.json');
  names.sort((a,b)=>sortKey(a)<sortKey(b)?-1:sortKey(a)>sortKey(b)?1:0);
  for(const entry of names.slice(0,Math.max(0,names.length-n))){try{await e.removeEntry(entry)}catch(error){if(error?.name!=='NotFoundError')throw error}}
  return name;
 };
 const locked=()=>globalThis.navigator?.locks?.request?globalThis.navigator.locks.request('ayaka-backup-folder-write',run):run();
 const pending=(x.pending??Promise.resolve()).catch(()=>{}).then(locked);x.pending=pending;return pending;
}
`;
  replace(folder, section(folder, 'async function b(e,t,n){', 'function S(){'), folderFunctions,
    'abort failed stream; verify readback; serialize unique writes; prune verified history');
  const db = 'workspace-db-Bl_sbHub.js', room = 'room-DXBbTkzY.js', page = 'page-chrome-DSyclpxI.js';
  for (const name of [room, page]) next.set(name, 'import{relationCandidates as ayakaRelationCandidates}from"./' + relationName + '";' + next.get(name));
  replace(room, 'relationNames:y(e.page,e.prop),readOnly:!e.editable', 'relationNames:y(e.page,e.prop),relationRows:ayakaRelationCandidates(e.prop,e.ctx),readOnly:!e.editable', 'table/list relation rows');
  replace(room, 'relationNames:y,templates:f.templates', 'relationNames:y,relationRows:e=>ayakaRelationCandidates(e,p),relationReadOnly:e=>!F(Oe(i,e.id,a)),templates:f.templates', 'surface resolver and source permission');
  replace(db, 'onSetProp:u,formulaText:f,relationNames:p}=e,m=In(t,n)', 'onSetProp:u,formulaText:f,relationNames:p,relationRows:ayakaRelationRows,relationReadOnly:ayakaRelationReadOnly}=e,m=In(t,n)', 'capture card relation callbacks outside property map');
  replace(db, 'relationNames:p?.(r,n),onSet:e=>l(r.id,n.id,e)', 'relationNames:p?.(r,n),relationRows:ayakaRelationRows?.(n),readOnly:n.type===`relation`&&(t.locked||r.locked||ayakaRelationReadOnly?.(r)),onSet:e=>l(r.id,n.id,e)', 'shared card target choices and permissions');
  replace(db, 'onCreateRow:a,onPatchView:o}=e,s=Wa(n),c=Xa(t,n)', 'onCreateRow:a,onPatchView:o,relationRows:ayakaRelationRows,relationReadOnly:ayakaRelationReadOnly}=e,s=Wa(n),c=Xa(t,n)', 'form resolver/permission callbacks');
  replace(db, 'prop:e,row:x,db:t,lang:i,inline:!0,onSet:t=>S(e.id,t)', 'prop:e,row:x,db:t,lang:i,relationRows:ayakaRelationRows?.(e),readOnly:e.type===`relation`&&(t.locked||ayakaRelationReadOnly?.({id:t.pageId})),inline:!0,onSet:t=>S(e.id,t)', 'form choices and parent permission');
  replace(page, 'relationRows:s?s.rows.flatMap(e=>n.pages[e]?[n.pages[e]]:[]):void 0,onSet:t=>d(e.id,t)', 'relationRows:ayakaRelationCandidates(e,f),onSet:t=>d(e.id,t)', 'full-page same valid target choices');
  replace(db, 'ho(t,n,e.db,e.formulaText,r)||Y(`empty`,r)', '(t.type===`relation`?(e.relationNames??[]).map(e=>e||Y(`untitled`,r)).join(`, `):ho(t,n,e.db,e.formulaText,r))||Y(`empty`,r)', 'relation accessible label follows visible names');
  next.set(relationName, relationSource);
  return { modules: next, changes, relationName };
}
module.exports = { sha, pins, relationSource, relationName, patchModules };
