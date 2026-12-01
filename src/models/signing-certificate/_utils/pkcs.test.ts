// @vitest-environment node
import { describe, expect, test } from 'vitest'

import {
  createTestPfx,
  verifyDetachedSignature
} from '@/tests/_utils/signing-certificate'

import { parseHolder, readPfx, signDetached } from './pkcs'

describe('parseHolder', () => {
  test('Reads the name and the document of an e-CPF or e-CNPJ', () => {
    expect(parseHolder('EMPRESA TESTE LTDA:11222333000181')).toEqual({
      name: 'EMPRESA TESTE LTDA',
      document: '11222333000181'
    })
    expect(parseHolder('FULANA DE TAL:52998224725')).toEqual({
      name: 'FULANA DE TAL',
      document: '52998224725'
    })
  })

  test('Refuses a common name without the document of ICP-Brasil', () => {
    expect(parseHolder('Empresa Teste')).toBeNull()
    expect(parseHolder('Empresa Teste:123')).toBeNull()
  })
})

describe('readPfx', () => {
  test('Reads the key, the certificate and its holder', () => {
    const certificate = readPfx(createTestPfx(), 'senha-do-certificado')

    expect(certificate).toMatchObject({
      holderName: 'EMPRESA TESTE LTDA',
      holderDocument: '11222333000181',
      validFrom: new Date('2026-01-01T00:00:00Z'),
      validUntil: new Date('2027-01-01T00:00:00Z')
    })
  })

  test('Throws on a wrong password', () => {
    expect(() => readPfx(createTestPfx(), 'outra-senha')).toThrow()
  })

  test('Refuses a certificate without an ICP-Brasil holder', () => {
    expect(
      readPfx(
        createTestPfx({ commonName: 'Empresa Teste' }),
        'senha-do-certificado'
      )
    ).toBeNull()
  })
})

describe('signDetached', () => {
  test('Signs the content in a detached signature that verifies only with it', async () => {
    const certificate = readPfx(createTestPfx(), 'senha-do-certificado')!
    const content = Buffer.from('01|1|11222333000181\r\n', 'latin1')

    const signature = await signDetached({
      content,
      certificate,
      signedAt: new Date('2026-11-30T12:00:00Z')
    })

    expect(await verifyDetachedSignature({ content, signature })).toBe(true)
    expect(
      await verifyDetachedSignature({
        content: Buffer.from('outro conteúdo', 'latin1'),
        signature
      })
    ).toBe(false)
  })
})
