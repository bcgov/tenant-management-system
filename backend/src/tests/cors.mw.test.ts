import express, { Request, Response } from 'express'
import request from 'supertest'
import { checkCors } from '../common/cors.mw'
import logger from '../common/logger'

jest.mock('../common/logger', () => ({
  __esModule: true,
  default: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}))

const mockWarn = logger.warn as jest.Mock

const createApp = (allowedOrigins: string[]) => {
  const app = express()
  app.set('trust proxy', 'loopback, linklocal, uniquelocal')
  app.use(checkCors(allowedOrigins))
  app.get('/v1/tenants', (_req: Request, res: Response) => {
    res.json({ ok: true })
  })
  app.use(
    (
      error: Error,
      _req: Request,
      res: Response,
      _next: express.NextFunction,
    ) => {
      res.status(500).json({ message: error.message })
    },
  )
  return app
}

describe('checkCors', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('allows a request with no origin', async () => {
    const response = await request(createApp(['https://cstar.gov.bc.ca'])).get(
      '/v1/tenants',
    )

    expect(response.status).toBe(200)
    expect(mockWarn).not.toHaveBeenCalled()
  })

  it('allows a listed origin', async () => {
    const response = await request(createApp(['https://cstar.gov.bc.ca']))
      .get('/v1/tenants')
      .set('Origin', 'https://cstar.gov.bc.ca')

    expect(response.status).toBe(200)
    expect(response.headers['access-control-allow-origin']).toBe(
      'https://cstar.gov.bc.ca',
    )
  })

  it('allows any origin when the list has a wildcard', async () => {
    const response = await request(createApp(['*']))
      .get('/v1/tenants')
      .set('Origin', 'https://anywhere.example')

    expect(response.status).toBe(200)
  })

  it('refuses an origin that is not listed as before and logs who sent it', async () => {
    const response = await request(createApp(['https://cstar.gov.bc.ca']))
      .get('/v1/tenants')
      .set('Origin', 'https://evil.example')
      .set('X-Forwarded-For', '203.0.113.20')
      .set('User-Agent', 'sqlmap/1.7')

    expect(response.status).toBe(500)
    expect(mockWarn).toHaveBeenCalledWith(
      'CORS Error: This site https://evil.example does not have access',
      expect.objectContaining({
        origin: 'https://evil.example',
        clientIp: '203.0.113.20',
        userAgent: 'sqlmap/1.7',
      }),
    )
  })
})
