import { crc32 } from 'node:zlib'

type TZipEntry = { name: string; content: Buffer }

// DOS time and date of 1980-01-01 00:00, the earliest a ZIP holds, so the same files make the same archive
const DOS_TIME = 0
const DOS_DATE = (1 << 5) | 1

const VERSION = 20
// Bit 11 of the general purpose flag: the names are UTF-8
const UTF8_FLAG = 1 << 11
const STORED = 0

// The signatures "PK\3\4", "PK\1\2" and "PK\5\6", read as little-endian numbers
const LOCAL_FILE_HEADER = 67_324_752
const CENTRAL_DIRECTORY_HEADER = 33_639_248
const END_OF_CENTRAL_DIRECTORY = 101_010_256

// The AEJ and its signature are already small, so they are stored without compression: a few lines of
// the format instead of a dependency (APPNOTE.TXT, sections 4.3.7, 4.3.12 and 4.3.16)
export const createZip = (entries: TZipEntry[]): Buffer => {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const { name, content } of entries) {
    const fileName = Buffer.from(name, 'utf8')
    const checksum = crc32(content)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(LOCAL_FILE_HEADER, 0)
    local.writeUInt16LE(VERSION, 4)
    local.writeUInt16LE(UTF8_FLAG, 6)
    local.writeUInt16LE(STORED, 8)
    local.writeUInt16LE(DOS_TIME, 10)
    local.writeUInt16LE(DOS_DATE, 12)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(content.length, 18)
    local.writeUInt32LE(content.length, 22)
    local.writeUInt16LE(fileName.length, 26)
    local.writeUInt16LE(0, 28)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(CENTRAL_DIRECTORY_HEADER, 0)
    central.writeUInt16LE(VERSION, 4)
    central.writeUInt16LE(VERSION, 6)
    central.writeUInt16LE(UTF8_FLAG, 8)
    central.writeUInt16LE(STORED, 10)
    central.writeUInt16LE(DOS_TIME, 12)
    central.writeUInt16LE(DOS_DATE, 14)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(content.length, 20)
    central.writeUInt32LE(content.length, 24)
    central.writeUInt16LE(fileName.length, 28)
    central.writeUInt32LE(offset, 42)

    localParts.push(local, fileName, content)
    centralParts.push(central, fileName)
    offset += local.length + fileName.length + content.length
  }

  const centralDirectory = Buffer.concat(centralParts)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(END_OF_CENTRAL_DIRECTORY, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralDirectory.length, 12)
  end.writeUInt32LE(offset, 16)

  return Buffer.concat([...localParts, centralDirectory, end])
}
