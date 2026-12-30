// The server allocates the stem for each persisted file. Exporting another
// format of the same document must not allocate a second sequence number.
export function documentFileName(number, extension) {
  if (!/^[a-z0-9]{1,12}$/i.test(extension)) throw Error('INVALID_FILE_EXTENSION');
  const stem = String(number || '').trim().replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'_').replace(/[. ]+$/g,'');
  const safe = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem) ? '_'+stem : stem;
  return (safe || 'Document')+'.'+extension.toLowerCase();
}
