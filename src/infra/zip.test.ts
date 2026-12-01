// @vitest-environment node
import { describe, expect, test } from 'vitest'
import * as xlsx from 'xlsx'

import { createZip } from './zip'

describe('createZip', () => {
  test('Creates an archive that a ZIP reader opens with every file', () => {
    const text = Buffer.from('01|1|11222333000181\r\n', 'latin1')
    const signature = Buffer.from([0x30, 0x82, 0x01, 0x00])

    const archive = xlsx.CFB.read(
      createZip([
        { name: 'AEJ.txt', content: text },
        { name: 'AEJ.txt.p7s', content: signature }
      ]),
      { type: 'buffer' }
    )

    const readFile = (name: string): Buffer =>
      Buffer.from(
        archive.FileIndex[
          archive.FullPaths.findIndex((path: string) => path.endsWith(name))
        ].content as Uint8Array
      )
    expect(readFile('/AEJ.txt')).toEqual(text)
    expect(readFile('/AEJ.txt.p7s')).toEqual(signature)
  })
})
