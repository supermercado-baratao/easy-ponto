import { generateKeyPairSync, webcrypto } from 'node:crypto'

import forge from 'node-forge'
import * as pkijs from 'pkijs'

const cryptoEngine = new pkijs.CryptoEngine({
  name: 'node',
  crypto: webcrypto as unknown as Crypto
})

const toArrayBuffer = (buffer: Buffer): ArrayBuffer =>
  buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer

// A self-signed certificate with the common name of an ICP-Brasil e-CNPJ, so no real one goes into the
// repository. Node generates the key, since forge takes seconds to do it in JavaScript
export const createTestPfx = ({
  commonName = 'EMPRESA TESTE LTDA:11222333000181',
  password = 'senha-do-certificado',
  validFrom = new Date('2026-01-01T00:00:00Z'),
  validUntil = new Date('2027-01-01T00:00:00Z')
}: {
  commonName?: string
  password?: string
  validFrom?: Date
  validUntil?: Date
} = {}): Buffer => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  })
  const key = forge.pki.privateKeyFromPem(privateKey)
  const certificate = forge.pki.createCertificate()
  certificate.publicKey = forge.pki.publicKeyFromPem(publicKey)
  certificate.serialNumber = '01'
  certificate.validity.notBefore = validFrom
  certificate.validity.notAfter = validUntil
  const attributes = [{ name: 'commonName', value: commonName }]
  certificate.setSubject(attributes)
  certificate.setIssuer(attributes)
  certificate.sign(key, forge.md.sha256.create())
  const pfx = forge.pkcs12.toPkcs12Asn1(key, [certificate], password, {
    algorithm: '3des'
  })
  return Buffer.from(forge.asn1.toDer(pfx).getBytes(), 'binary')
}

export const verifyDetachedSignature = async ({
  content,
  signature
}: {
  content: Buffer
  signature: Buffer
}): Promise<boolean> => {
  const contentInfo = pkijs.ContentInfo.fromBER(toArrayBuffer(signature))
  const signedData = new pkijs.SignedData({ schema: contentInfo.content })
  try {
    return await signedData.verify(
      { signer: 0, data: toArrayBuffer(content), checkChain: false },
      cryptoEngine
    )
  } catch (error) {
    // pkijs throws, instead of returning false, when the content doesn't match the digest
    if (error instanceof pkijs.SignedDataVerifyError) return false
    throw error
  }
}
