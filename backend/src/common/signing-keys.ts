import { requestJson } from './http'

const REQUEST_TIMEOUT_MS = 5000
const KEYS_REUSE_MS = 10000

interface SigningKeys {
  keys: unknown[]
}

let latestKeys: SigningKeys | null = null
let latestKeysExpireAt = 0
let keysRequest: ReturnType<typeof requestSigningKeys> | null = null

const requestSigningKeys = async (jwksUri: string) => {
  try {
    const signingKeys = (await requestJson(jwksUri, {
      timeoutMs: REQUEST_TIMEOUT_MS,
    })) as SigningKeys

    latestKeys = signingKeys
    latestKeysExpireAt = Date.now() + KEYS_REUSE_MS

    return signingKeys
  } finally {
    keysRequest = null
  }
}

export const getSigningKeys = async (jwksUri: string) => {
  if (latestKeys && Date.now() < latestKeysExpireAt) {
    return latestKeys
  }

  keysRequest ??= requestSigningKeys(jwksUri)
  return await keysRequest
}
