import { createHash, webcrypto } from 'node:crypto'

import * as asn1js from 'asn1js'
import forge from 'node-forge'
import * as pkijs from 'pkijs'

import { CNPJ_LENGTH, CPF_LENGTH } from '@/constants/length'

export type TCertificateContent = {
  certificateDer: Buffer
  chainDer: Buffer[]
  privateKeyDer: Buffer
  holderName: string
  holderDocument: string
  validFrom: Date
  validUntil: Date
}

const OID_DATA = '1.2.840.113549.1.7.1'
const OID_CONTENT_TYPE = '1.2.840.113549.1.9.3'
const OID_MESSAGE_DIGEST = '1.2.840.113549.1.9.4'
const OID_SIGNING_TIME = '1.2.840.113549.1.9.5'
const OID_SIGNING_CERTIFICATE_V2 = '1.2.840.113549.1.9.16.2.47'

// Node's WebCrypto, so pkijs doesn't look for a browser one
const cryptoEngine = new pkijs.CryptoEngine({
  name: 'node',
  crypto: webcrypto as unknown as Crypto
})

const toBuffer = (bytes: string): Buffer => Buffer.from(bytes, 'binary')

const toArrayBuffer = (buffer: Buffer): ArrayBuffer =>
  buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer

const toDer = (asn1: forge.asn1.Asn1): Buffer =>
  toBuffer(forge.asn1.toDer(asn1).getBytes())

// DOC-ICP-04: the common name of an e-CPF or e-CNPJ ends with the holder's document after a colon
const HOLDER_PATTERN = new RegExp(
  String.raw`^(.+):(\d{${CPF_LENGTH}}|\d{${CNPJ_LENGTH}})$`
)

export const parseHolder = (
  commonName: string
): { name: string; document: string } | null => {
  const match = HOLDER_PATTERN.exec(commonName.trim())
  return match ? { name: match[1].trim(), document: match[2] } : null
}

const getBags = (
  pfx: forge.pkcs12.Pkcs12Pfx,
  bagType: string
): forge.pkcs12.Bag[] => pfx.getBags({ bagType })[bagType] ?? []

// forge reads the legacy algorithms many A1 certificates still use (3DES, RC2), which WebCrypto doesn't
export const readPfx = (
  pfx: Buffer,
  password: string
): TCertificateContent | null => {
  const asn1 = forge.asn1.fromDer(
    forge.util.createBuffer(pfx.toString('binary'))
  )
  const parsed = forge.pkcs12.pkcs12FromAsn1(asn1, false, password)
  const key = [
    ...getBags(parsed, forge.pki.oids.pkcs8ShroudedKeyBag),
    ...getBags(parsed, forge.pki.oids.keyBag)
  ].find((bag) => bag.key)?.key as forge.pki.rsa.PrivateKey | undefined
  if (!key) return null
  const certificates = getBags(parsed, forge.pki.oids.certBag)
    .map((bag) => bag.cert)
    .filter((cert): cert is forge.pki.Certificate => !!cert)
  const certificate = certificates.find(
    (cert) =>
      (cert.publicKey as forge.pki.rsa.PublicKey).n?.equals(key.n) ?? false
  )
  if (!certificate) return null
  const commonName = certificate.subject.getField('CN')?.value
  const holder = typeof commonName === 'string' ? parseHolder(commonName) : null
  if (!holder) return null

  return {
    certificateDer: toDer(forge.pki.certificateToAsn1(certificate)),
    chainDer: certificates
      .filter((cert) => cert !== certificate)
      .map((cert) => toDer(forge.pki.certificateToAsn1(cert))),
    privateKeyDer: toDer(
      forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(key))
    ),
    holderName: holder.name,
    holderDocument: holder.document,
    validFrom: certificate.validity.notBefore,
    validUntil: certificate.validity.notAfter
  }
}

const createAttribute = (
  type: string,
  value: asn1js.AsnType
): pkijs.Attribute => new pkijs.Attribute({ type, values: [value] })

const sequence = (value: asn1js.AsnType[]): asn1js.Sequence =>
  new asn1js.Sequence({ value })

const sha256 = (content: Buffer): ArrayBuffer =>
  toArrayBuffer(createHash('sha256').update(content).digest())

// RFC 5035: the hash of the signer's certificate binds it to the signature, which CAdES requires
const createSigningCertificateV2 = (
  certificate: pkijs.Certificate,
  certificateDer: Buffer
): asn1js.Sequence => {
  const directoryName = new asn1js.Constructed({
    idBlock: { tagClass: 3, tagNumber: 4 },
    value: [certificate.issuer.toSchema()]
  })
  const issuerSerial = sequence([
    sequence([directoryName]),
    certificate.serialNumber
  ])
  const certificateHash = new asn1js.OctetString({
    valueHex: sha256(certificateDer)
  })
  return sequence([sequence([sequence([certificateHash, issuerSerial])])])
}

// Portaria 671, art. 86: the AEJ goes with a detached CAdES signature (.p7s) made with SHA-256
export const signDetached = async ({
  content,
  certificate: { certificateDer, chainDer, privateKeyDer },
  signedAt
}: {
  content: Buffer
  certificate: Pick<
    TCertificateContent,
    'certificateDer' | 'chainDer' | 'privateKeyDer'
  >
  signedAt: Date
}): Promise<Buffer> => {
  const certificate = pkijs.Certificate.fromBER(toArrayBuffer(certificateDer))
  const chain = chainDer.map((der) =>
    pkijs.Certificate.fromBER(toArrayBuffer(der))
  )
  const signedAttributes = [
    createAttribute(
      OID_CONTENT_TYPE,
      new asn1js.ObjectIdentifier({ value: OID_DATA })
    ),
    createAttribute(
      OID_SIGNING_TIME,
      new asn1js.UTCTime({ valueDate: signedAt })
    ),
    createAttribute(
      OID_MESSAGE_DIGEST,
      new asn1js.OctetString({ valueHex: sha256(content) })
    ),
    createAttribute(
      OID_SIGNING_CERTIFICATE_V2,
      createSigningCertificateV2(certificate, certificateDer)
    )
  ]
  const signerInfo = new pkijs.SignerInfo({
    version: 1,
    sid: new pkijs.IssuerAndSerialNumber({
      issuer: certificate.issuer,
      serialNumber: certificate.serialNumber
    }),
    signedAttrs: new pkijs.SignedAndUnsignedAttributes({
      type: 0,
      attributes: signedAttributes
    })
  })
  const signedData = new pkijs.SignedData({
    version: 1,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({
      eContentType: OID_DATA
    }),
    signerInfos: [signerInfo],
    certificates: [certificate, ...chain]
  })
  const privateKey = await webcrypto.subtle.importKey(
    'pkcs8',
    privateKeyDer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  )
  await signedData.sign(
    privateKey as unknown as CryptoKey,
    0,
    'SHA-256',
    undefined,
    cryptoEngine
  )
  const contentInfo = new pkijs.ContentInfo({
    contentType: pkijs.ContentInfo.SIGNED_DATA,
    content: signedData.toSchema(true)
  })
  return Buffer.from(contentInfo.toSchema().toBER())
}
