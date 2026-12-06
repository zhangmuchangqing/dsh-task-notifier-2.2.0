/**
 * Deterministic pin for Framework csc builds.
 *
 * csc 14.8 (the last .NET Framework compiler) has no /deterministic switch. Each
 * build differs from the last in exactly two metadata fields:
 *   1. the COFF TimeDateStamp (PE header + 8) — the wall-clock build time;
 *   2. the MVID — the first GUID of the CLI metadata #GUID heap.
 * Neither is code, the CLI format defines no checksum over them, and Roslyn's own
 * /deterministic mode handles them the same way (fixed timestamp + content-hash
 * MVID). This script locates both without hard-coded offsets — the MVID offset
 * moves whenever the sources change — and overwrites them with a caller-supplied
 * 32-hex-digit seed (the low half also seeds the timestamp, so one input drives
 * both fields).
 *
 * Usage: node pin-helper-mvid.mjs <exe> <seed-hex-32>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , exe, seedHex] = process.argv;
if (!exe || !seedHex || !/^[0-9a-f]{32}$/i.test(seedHex)) {
  console.error('Usage: node pin-helper-mvid.mjs <exe> <seed-hex-32>');
  process.exit(2);
}
const bytes = readFileSync(exe);
const u16 = off => bytes.readUInt16LE(off);
const u32 = off => bytes.readUInt32LE(off);

// --- COFF TimeDateStamp -------------------------------------------------------
const peOffset = u32(0x3c);
if (bytes.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') throw Error('not a PE image');
const timestampOffset = peOffset + 8;
const seed = Buffer.from(seedHex.toLowerCase(), 'hex');
const pinnedTimestamp = seed.readUInt32LE(0) & 0x7fff_ffff; // stay a plausible pre-2038 stamp
bytes.writeUInt32LE(pinnedTimestamp, timestampOffset);

// --- MVID via PE → CLI header → metadata root → #GUID stream -------------------
const coff = peOffset + 4;
const sections = u16(coff + 2);
const optionalSize = u16(coff + 16);
const optional = coff + 20;
const magic = u16(optional);
if (magic !== 0x10b) throw Error('only PE32 (0x10b) images are supported');
const dataDir = optional + 96;
const cliRva = u32(dataDir + 14 * 8);
if (!cliRva) throw Error('image has no CLR header');
const sectionTable = optional + optionalSize;
const rvaToFile = rva => {
  for (let i = 0; i < sections; i++) {
    const at = sectionTable + i * 40;
    const virtualSize = u32(at + 8), virtualAddress = u32(at + 12), rawSize = u32(at + 16), rawPointer = u32(at + 20);
    const span = Math.max(virtualSize, rawSize);
    if (rva >= virtualAddress && rva < virtualAddress + span) return rawPointer + (rva - virtualAddress);
  }
  throw Error('RVA does not map to a section');
};
const cli = rvaToFile(cliRva);
const metadataRva = u32(cli + 8);
const metadata = rvaToFile(metadataRva);
if (u32(metadata) !== 0x424a5342) throw Error('CLI metadata signature (BSJB) missing');
const versionLength = u32(metadata + 12);
let at = metadata + 16 + versionLength;
at += 2; // flags
const streamCount = u16(at); at += 2;
let mvidOffset = -1, guidSize = 0;
for (let i = 0; i < streamCount; i++) {
  const streamOffset = u32(at), streamSize = u32(at + 4);
  let nameAt = at + 8;
  let name = '';
  while (bytes[nameAt] !== 0) { name += String.fromCharCode(bytes[nameAt]); nameAt++; }
  nameAt++; // trailing padding byte
  if (name === '#GUID') { mvidOffset = metadata + streamOffset; guidSize = streamSize; }
  at = nameAt;
  if (at % 4 !== 0) at += 4 - (at % 4);
}
if (mvidOffset < 0 || guidSize < 16) throw Error('#GUID stream with a full MVID entry not found');
for (let i = 0; i < 16; i++) bytes[mvidOffset + i] = seed[i * 2] ^ seed[i * 2 + 1];
writeFileSync(exe, bytes);
console.log(JSON.stringify({ exe, timestampOffset, pinnedTimestamp, mvidOffset, guidSize }));
