/* Track the latest in-memory book metadata for each outstanding write. */
function createMetadataRecovery(){
  const entries=new Map(),failed=new Set();
  function begin(id,snapshot){
    const entry={id,snapshot,inFlight:true};entries.set(id,entry);return entry;
  }
  function settle(entry,success){
    if(entries.get(entry.id)!==entry)return false;
    entry.inFlight=false;
    if(success){entries.delete(entry.id);failed.delete(entry.id);}
    else failed.add(entry.id);
    return true;
  }
  return {entries,failed,begin,settle};
}
if(typeof module!=="undefined")module.exports={createMetadataRecovery};
