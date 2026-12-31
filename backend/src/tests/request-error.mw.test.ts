import express, { Request, Response } from 'express'
import request from 'supertest'
import Joi from 'joi'
import { validate } from '../common/validate.mw'
import { ValidationError } from '../errors/ValidationError'
import { handleRequestError, routeNotFound } from '../common/request-error.mw'
import { getRequestPath } from '../common/request-caller'
import { TMSConstants } from '../common/tms.constants'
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
const mockError = logger.error as jest.Mock

const createApp = () => {
  const app = express()
  app.set('trust proxy', 'loopback, linklocal, uniquelocal')
  app.use(express.json())
  app.post(
    '/v1/groups',
    validate({
      body: Joi.object({
        name: Joi.string().max(5).required(),
        description: Joi.string().required(),
      }).options({ abortEarly: false }),
    }),
    (_req: Request, res: Response) => {
      res.status(201).json({ ok: true })
    },
  )
  app.get('/v1/broken', () => {
    throw new Error('database down')
  })
  app.use(routeNotFound)
  app.use(handleRequestError)
  return app
}

describe('request error handling', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('when the route does not exist', () => {
    it('sends back a JSON 404 that explains what to check', async () => {
      const response = await request(createApp()).get('/.env')

      expect(response.status).toBe(404)
      expect(response.body).toEqual({
        name: 'Not Found',
        message: TMSConstants.ROUTE_NOT_FOUND,
        httpResponseCode: 404,
        errorMessage: 'Not Found',
      })
    })

    it('logs the method, the path without its query, and the real client IP', async () => {
      await request(createApp())
        .get('/wp-login.php?user=sam@gov.bc.ca')
        .set('X-Forwarded-For', '203.0.113.9')

      expect(mockWarn).toHaveBeenCalledWith(
        'Route not found',
        expect.objectContaining({
          method: 'GET',
          path: '/wp-login.php',
          clientIp: '203.0.113.9',
        }),
      )
    })

    it('does not trust a client IP sent by the caller through a public address', async () => {
      await request(createApp())
        .get('/admin')
        .set('X-Forwarded-For', '10.0.0.5, 203.0.113.9')

      expect(mockWarn).toHaveBeenCalledWith(
        'Route not found',
        expect.objectContaining({ clientIp: '203.0.113.9' }),
      )
    })
  })

  describe('caller details on security lines', () => {
    it('adds the user agent, cut to 100 characters', async () => {
      await request(createApp())
        .get('/admin')
        .set('User-Agent', `sqlmap/1.7 ${'x'.repeat(300)}`)

      const meta = mockWarn.mock.calls[0][1]
      expect(meta.userAgent).toHaveLength(100)
      expect(meta.userAgent.startsWith('sqlmap/1.7')).toBe(true)
    })

    it('still logs a rejected request when a validation item has no path', () => {
      const error = Object.assign(Object.create(ValidationError.prototype), {
        statusCode: 400,
        details: { body: [{ message: 'bad', type: 'any.invalid' }] },
      }) as ValidationError
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      } as unknown as Response
      const req = { method: 'POST', headers: {} } as Request

      handleRequestError(error, req, res, jest.fn())

      expect(res.status).toHaveBeenCalledWith(400)
      expect(mockWarn).toHaveBeenCalledWith(
        'Request rejected',
        expect.objectContaining({ fields: ['body.'] }),
      )
    })
  })

  describe('when the request body cannot be read', () => {
    it('sends back a 400, not a 500, for a body that is not valid JSON', async () => {
      const response = await request(createApp())
        .post('/v1/groups')
        .set('Content-Type', 'application/json')
        .send('{"name": ')

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        name: 'Bad Request',
        message: TMSConstants.REQUEST_BODY_NOT_JSON,
        httpResponseCode: 400,
        errorMessage: 'Bad Request',
      })
      expect(mockWarn).toHaveBeenCalledWith(
        'Request body rejected',
        expect.objectContaining({
          reason: 'entity.parse.failed',
          method: 'POST',
          path: '/v1/groups',
        }),
      )
      expect(mockError).not.toHaveBeenCalled()
    })

    it('sends back a 413 for a body that is too large', async () => {
      const response = await request(createApp())
        .post('/v1/groups')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ name: 'a', description: 'x'.repeat(200_000) }))

      expect(response.status).toBe(413)
      expect(response.body).toEqual({
        name: 'Bad Request',
        message: TMSConstants.REQUEST_BODY_TOO_LARGE,
        httpResponseCode: 413,
        errorMessage: 'Payload Too Large',
      })
    })

    it('sends back the matching status for other body problems', async () => {
      const response = await request(createApp())
        .post('/v1/groups')
        .set('Content-Type', 'application/json; charset=klingon')
        .send('{}')

      expect(response.status).toBe(415)
      expect(response.body.message).toBe(TMSConstants.REQUEST_BODY_UNREADABLE)
      expect(response.body.errorMessage).toBe('Unsupported Media Type')
    })
  })

  describe('when the request fails validation', () => {
    it('keeps the same response as before', async () => {
      const response = await request(createApp())
        .post('/v1/groups')
        .send({ name: 'too long name' })

      expect(response.status).toBe(400)
      expect(response.body).toEqual(
        expect.objectContaining({
          name: 'ValidationError',
          statusCode: 400,
        }),
      )
    })

    it('logs the names of the invalid fields but never their values', async () => {
      await request(createApp())
        .post('/v1/groups')
        .send({ name: 'secret-value-123' })

      expect(mockWarn).toHaveBeenCalledWith(
        'Request rejected',
        expect.objectContaining({
          method: 'POST',
          route: '/v1/groups',
          fields: ['body.name', 'body.description'],
        }),
      )
      expect(JSON.stringify(mockWarn.mock.calls)).not.toContain(
        'secret-value-123',
      )
    })
  })

  describe('when something unexpected goes wrong', () => {
    it('sends back a 500 and logs it as an error', async () => {
      const response = await request(createApp()).get('/v1/broken')

      expect(response.status).toBe(500)
      expect(response.body.message).toBe(
        'Error occurred while processing the request',
      )
      expect(mockError).toHaveBeenCalledWith('Unhandled route error', {
        error: 'database down',
      })
    })
  })
})

describe('getRequestPath', () => {
  it('cuts very long paths down to 200 characters', () => {
    const req = { originalUrl: `/${'a'.repeat(500)}?q=1` } as Request

    expect(getRequestPath(req)).toHaveLength(200)
  })

  it('falls back to the url when there is no original url', () => {
    const req = { url: '/v1/tenants?x=1' } as Request

    expect(getRequestPath(req)).toBe('/v1/tenants')
  })
})
