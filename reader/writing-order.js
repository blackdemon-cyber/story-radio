function reorderStoryChapters(chapters,id,direction){
  if(!Array.isArray(chapters)||![-1,1].includes(direction))return null;
  const from=chapters.findIndex(ch=>ch.id===id),to=from+direction;
  if(from<0||to<0||to>=chapters.length)return null;
  const ordered=chapters.slice();[ordered[from],ordered[to]]=[ordered[to],ordered[from]];return ordered;
}
if(typeof module!=="undefined")module.exports={reorderStoryChapters};
