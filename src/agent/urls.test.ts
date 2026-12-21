import { describe, expect, test } from 'vitest'

import { parseAppUrls } from './urls'

describe('parseAppUrls', () => {
  test('Splits the addresses by comma, in order, ignoring blanks', () => {
    expect(
      parseAppUrls(' https://ponto.example.com , ,http://192.168.1.10:3002 ')
    ).toEqual(['https://ponto.example.com', 'http://192.168.1.10:3002'])
  })

  test('Returns no address when the variable is missing', () => {
    expect(parseAppUrls()).toEqual([])
  })

  test('Refuses a malformed address even when another one is valid', () => {
    expect(() =>
      parseAppUrls('https://ponto.example.com,ponto.example.com')
    ).toThrow('"ponto.example.com"')
  })

  test('Refuses an address that is not http or https', () => {
    expect(() => parseAppUrls('ftp://ponto.example.com')).toThrow('é inválido')
  })
})
