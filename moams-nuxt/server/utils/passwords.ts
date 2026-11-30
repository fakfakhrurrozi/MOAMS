import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const prefix = 'scrypt'

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const digest = scryptSync(password, salt, 64).toString('hex')
  return `${prefix}$${salt}$${digest}`
}

export function verifyPassword(password: string, passwordHash?: string, legacyPassword?: string) {
  if (!passwordHash) return Boolean(legacyPassword && password === legacyPassword)
  const [algorithm, salt, storedDigest] = passwordHash.split('$')
  if (algorithm !== prefix || !salt || !storedDigest) return false
  const actual = scryptSync(password, salt, 64)
  const expected = Buffer.from(storedDigest, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

