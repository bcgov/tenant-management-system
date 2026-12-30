import type * as SigningKeysModule from '../common/signing-keys'

const JWKS_URI = 'http://localhost/jwks'
const OLD_KEYS = { keys: [{ kid: 'old-key' }] }
const NEW_KEYS = { keys: [{ kid: 'new-key' }] }

const mockFetch = jest.fn()
const originalFetch = globalThis.fetch

let getSigningKeys: typeof SigningKeysModule.getSigningKeys

const respondWith = (body: unknown, status = 200) =>
  mockFetch.mockImplementationOnce(
    async () => new Response(JSON.stringify(body), { status }),
  )

beforeEach(() => {
  jest.resetModules()
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
  mockFetch.mockReset()
  globalThis.fetch = mockFetch
  getSigningKeys = jest.requireActual<typeof SigningKeysModule>(
    '../common/signing-keys',
  ).getSigningKeys
})

afterEach(() => {
  jest.useRealTimers()
  globalThis.fetch = originalFetch
})

describe('getting the signing keys', () => {
  it('asks the sign in server with a time limit', async () => {
    respondWith(OLD_KEYS)

    await expect(getSigningKeys(JWKS_URI)).resolves.toEqual(OLD_KEYS)

    expect(mockFetch).toHaveBeenCalledWith(
      JWKS_URI,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })

  it('uses the same keys again for 10 seconds', async () => {
    respondWith(OLD_KEYS)

    await getSigningKeys(JWKS_URI)
    jest.advanceTimersByTime(9999)

    await expect(getSigningKeys(JWKS_URI)).resolves.toEqual(OLD_KEYS)
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('picks up new keys after 10 seconds', async () => {
    respondWith(OLD_KEYS)
    respondWith(NEW_KEYS)

    await getSigningKeys(JWKS_URI)
    jest.advanceTimersByTime(10000)

    await expect(getSigningKeys(JWKS_URI)).resolves.toEqual(NEW_KEYS)
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('makes one request when many lookups arrive together', async () => {
    respondWith(OLD_KEYS)

    const lookups = Array.from({ length: 50 }, () => getSigningKeys(JWKS_URI))

    for (const lookup of lookups) {
      await expect(lookup).resolves.toEqual(OLD_KEYS)
    }
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('tries again straight after a failure', async () => {
    respondWith({ message: 'unavailable' }, 503)
    respondWith(OLD_KEYS)

    await expect(getSigningKeys(JWKS_URI)).rejects.toThrow(
      'Request failed with status code 503',
    )
    await expect(getSigningKeys(JWKS_URI)).resolves.toEqual(OLD_KEYS)
  })
})
