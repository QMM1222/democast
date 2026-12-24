export interface Caption { start: number; end: number; text: string }

/** Split long narration into readable captions while preserving the audio time range. */
export function splitCaption(caption: Caption, limit = 90): Caption[] {
  const text=caption.text.trim();
  if (!text) return [];
  if (text.length<=limit) return [{...caption,text}];
  const sentences=text.match(/[^.!?。！？]+[.!?。！？]*\s*/gu) ?? [text];
  const chunks:string[]=[];
  for (const sentence of sentences) {
    const trimmed=sentence.trim();
    if (!trimmed) continue;
    if (trimmed.length<=limit) {
      const last=chunks.length-1;
      if (last>=0 && `${chunks[last]} ${trimmed}`.length<=limit) chunks[last]+=` ${trimmed}`;
      else chunks.push(trimmed);
      continue;
    }
    let rest=trimmed;
    while (rest.length>limit) {
      let cut=rest.lastIndexOf(' ',limit);
      if (cut<limit/3) cut=limit;
      chunks.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trim();
    }
    if (rest) chunks.push(rest);
  }
  const total=chunks.reduce((sum,chunk)=>sum+chunk.length,0);
  const duration=Math.max(0,caption.end-caption.start);let cursor=caption.start;
  return chunks.map((chunk,index)=>{const end=index===chunks.length-1?caption.end:cursor+duration*chunk.length/total;const result={start:cursor,end,text:chunk};cursor=end;return result;});
}
