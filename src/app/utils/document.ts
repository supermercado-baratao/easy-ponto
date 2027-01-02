import { CNPJ_LENGTH, CPF_LENGTH } from '@/constants/length'

export const formatCpf = (cpf: string): string =>
  cpf.length === CPF_LENGTH
    ? cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
    : cpf

export const formatCnpj = (cnpj: string): string =>
  cnpj.length === CNPJ_LENGTH
    ? cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
    : cnpj

export const formatDocument = (document: string): string =>
  document.length === CNPJ_LENGTH ? formatCnpj(document) : formatCpf(document)
