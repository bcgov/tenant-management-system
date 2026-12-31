import { Request, Response } from 'express'
import Joi from 'joi'
import { validate } from '../common/validate.mw'
import { ValidationError } from '../errors/ValidationError'

const schema = {
  params: Joi.object({ id: Joi.string().guid().required() }),
  query: Joi.object({ page: Joi.number() }),
  body: Joi.object({ name: Joi.string().required() }),
}

const VALID_ID = '123e4567-e89b-12d3-a456-426614174000'

const runValidate = (req: Partial<Request>) => {
  const next = jest.fn()
  validate(schema)(req as Request, {} as Response, next)
  return next
}

describe('validate', () => {
  it('lets a valid request through without changing it', () => {
    const req = {
      params: { id: VALID_ID },
      query: { page: '2' },
      body: { name: 'Roads' },
    } as unknown as Request

    expect(runValidate(req)).toHaveBeenCalledWith()
    expect(req.query).toEqual({ page: '2' })
  })

  it('reports the problems in every part of the request', () => {
    const next = runValidate({
      params: { id: 'nope' },
      query: { page: 'x' },
      body: {},
    })

    const error = next.mock.calls[0][0]
    expect(error).toBeInstanceOf(ValidationError)
    expect(error.statusCode).toBe(400)
    expect(Object.keys(error.details)).toEqual(['params', 'query', 'body'])
    expect(error.details.body[0].message).toBe('"name" is required')
  })

  it('skips the body check when there is no body', () => {
    const next = runValidate({ params: { id: VALID_ID }, query: {} })

    expect(next).toHaveBeenCalledWith()
  })
})
