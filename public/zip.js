const utf8 = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});
const UTF8 = 1 << 11;
const DOS_EPOCH = 33;

async function crc32(blob) {
  let crc = 0xffffffff;
  for await (const bytes of blob.stream()) {
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function uniqueFilename(raw, filenames) {
  const safe = raw.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '') || 'file';
  let name = safe;
  const extensionIndex = safe.lastIndexOf('.');
  const stem = extensionIndex > 0 ? safe.slice(0, extensionIndex) : safe;
  const extension = extensionIndex > 0 ? safe.slice(extensionIndex) : '';
  for (let n = 2; filenames.has(name.toLowerCase()); n++) name = stem + ' (' + n + ')' + extension;
  filenames.add(name.toLowerCase());
  return name;
}

export async function zipFiles(files) {
  const chunks = [];
  const directory = [];
  const filenames = new Set();
  let offset = 0;
  for (const { name, blob } of files) {
    const filename = utf8.encode(uniqueFilename(name, filenames));
    const crc = await crc32(blob);
    const entry = new DataView(new ArrayBuffer(30));
    entry.setUint32(0, 0x04034b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, UTF8, true);
    entry.setUint16(12, DOS_EPOCH, true);
    entry.setUint32(14, crc, true);
    entry.setUint32(18, blob.size, true);
    entry.setUint32(22, blob.size, true);
    entry.setUint16(26, filename.length, true);
    chunks.push(entry.buffer, filename, blob);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, UTF8, true);
    central.setUint16(14, DOS_EPOCH, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, blob.size, true);
    central.setUint32(24, blob.size, true);
    central.setUint16(28, filename.length, true);
    central.setUint32(42, offset, true);
    directory.push(central.buffer, filename);
    offset += entry.byteLength + filename.length + blob.size;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directory.reduce((total, part) => total + part.byteLength, 0), true);
  end.setUint32(16, offset, true);
  return new Blob([...chunks, ...directory, end.buffer], { type: 'application/zip' });
}
