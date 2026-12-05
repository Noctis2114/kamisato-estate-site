export function relationCandidates(prop,ctx){
  if(prop.type!=='relation'||!prop.relationDbId)return[];
  const target=ctx.databases?.[prop.relationDbId];
  return target?target.rows.flatMap(id=>{const row=ctx.pages[id];return row&&row.deletedAt===null?[row]:[]}):[];
}
