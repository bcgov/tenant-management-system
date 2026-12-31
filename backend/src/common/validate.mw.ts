import { NextFunction, Request, Response } from 'express'
import type { ObjectSchema } from 'joi'
import {
  ValidationError,
  ValidationErrorDetails,
} from '../errors/ValidationError'

const REQUEST_PARTS = ['params', 'query', 'body'] as const

export interface RequestSchema {
  params?: ObjectSchema
  query?: ObjectSchema
  body?: ObjectSchema
}

const getValidationDetails = (schema: RequestSchema, req: Request) => {
  const details: ValidationErrorDetails = {}

  for (const part of REQUEST_PARTS) {
    const value: unknown = req[part]
    const error = value ? schema[part]?.validate(value).error : undefined

    if (error) {
      details[part] = error.details
    }
  }

  return details
}

export const validate =
  (schema: RequestSchema) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const details = getValidationDetails(schema, req)

    if (Object.keys(details).length > 0) {
      return next(new ValidationError(details))
    }

    next()
  }
