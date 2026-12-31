import { STATUS_CODES } from 'node:http'
import { NextFunction, Request, Response } from 'express'
import { ValidationError } from '../errors/ValidationError'
import logger from './logger'
import { sendErrorResponse } from './error.handler'
import { TMSConstants } from './tms.constants'
import { getRequestPath, getSecurityCaller } from './request-caller'

interface BodyReadError extends Error {
  type?: string
  status?: number
}

const BODY_ERROR_MESSAGES: Record<string, string> = {
  'entity.parse.failed': TMSConstants.REQUEST_BODY_NOT_JSON,
  'entity.too.large': TMSConstants.REQUEST_BODY_TOO_LARGE,
}

const isBodyReadError = (error: Error): error is BodyReadError => {
  const { type, status } = error as BodyReadError
  return (
    typeof type === 'string' &&
    typeof status === 'number' &&
    status >= 400 &&
    status < 500
  )
}

const getInvalidFields = (error: ValidationError) =>
  Object.entries(error.details).flatMap(([location, items]) =>
    (items ?? []).map(
      (item: { path?: (string | number)[] }) =>
        `${location}.${(item.path ?? []).join('.')}`,
    ),
  )

const rejectInvalidRequest = (
  error: ValidationError,
  req: Request,
  res: Response,
) => {
  logger.warn('Request rejected', {
    method: req.method,
    route: req.route?.path,
    fields: getInvalidFields(error),
    ...getSecurityCaller(req),
  })
  return res.status(error.statusCode).json({
    name: error.name,
    message: error.message,
    statusCode: error.statusCode,
    error: 'Bad Request',
    details: error.details,
  })
}

const rejectUnreadableBody = (
  error: BodyReadError,
  req: Request,
  res: Response,
) => {
  const status = error.status as number
  logger.warn('Request body rejected', {
    reason: error.type,
    method: req.method,
    path: getRequestPath(req),
    ...getSecurityCaller(req),
  })
  sendErrorResponse(
    res,
    'Bad Request',
    BODY_ERROR_MESSAGES[error.type as string] ??
      TMSConstants.REQUEST_BODY_UNREADABLE,
    status,
    STATUS_CODES[status] ?? 'Bad Request',
  )
}

export const routeNotFound = (req: Request, res: Response) => {
  logger.warn('Route not found', {
    method: req.method,
    path: getRequestPath(req),
    ...getSecurityCaller(req),
  })
  sendErrorResponse(
    res,
    'Not Found',
    TMSConstants.ROUTE_NOT_FOUND,
    404,
    'Not Found',
  )
}

export const handleRequestError = (
  error: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (error instanceof ValidationError) {
    return rejectInvalidRequest(error, req, res)
  }
  if (isBodyReadError(error)) {
    return rejectUnreadableBody(error, req, res)
  }
  logger.error('Unhandled route error', { error: error.message })
  sendErrorResponse(
    res,
    'Server Error',
    'Error occurred while processing the request',
    500,
    'Internal Server Error',
  )
}
