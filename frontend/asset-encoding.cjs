// Explicit exclusions override wildcards. Identity remains available unless the
// client rejects it; equal preferences favor precompressed Brotli, then gzip.
exports.preferredEncodings = header => {
 if(!header)return ['identity'];
 const values=new Map();
 for(const part of String(header).split(',')){
  const [raw,...parameters]=part.trim().toLowerCase().split(';');
  if(!raw)continue;
  const parameter=parameters.map(value=>value.trim()).find(value=>value.startsWith('q='));
  const quality=parameter?Number(parameter.slice(2)):1;
  values.set(raw,Number.isFinite(quality)&&quality>=0&&quality<=1?quality:0);
 }
 const wildcard=values.get('*');
 const quality=encoding=>values.get(encoding)??(encoding==='identity'?(wildcard===0?0:1):wildcard??0);
 return ['br','gzip','identity'].map((encoding,index)=>({encoding,index,quality:quality(encoding)}))
  .filter(item=>item.quality>0).sort((a,b)=>b.quality-a.quality||a.index-b.index).map(item=>item.encoding);
};
