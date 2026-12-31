import express, { NextFunction, Request, Response } from 'express'
import { Counter, Registry } from '@prometheus-io/client'
import { getRequestCaller, isHealthCheck } from './request-caller'

const metricsRegistry = new Registry()

const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'API requests by route and status code',
  labelNames: ['method', 'route', 'status_code', 'client'],
  registers: [metricsRegistry],
})

const refusedRequestsTotal = new Counter({
  name: 'refused_requests_total',
  help: 'Refused requests by reason',
  labelNames: ['reason'],
  registers: [metricsRegistry],
})

const opsAdminOverridesTotal = new Counter({
  name: 'ops_admin_overrides_total',
  help: 'Ops admin overrides by route',
  labelNames: ['route'],
  registers: [metricsRegistry],
})

const notificationFailuresTotal = new Counter({
  name: 'notification_failures_total',
  help: 'Failed notification emails by event',
  labelNames: ['event'],
  registers: [metricsRegistry],
})

export const countRefusedRequest = (reason: string) => {
  refusedRequestsTotal.inc({ reason })
}

export const countOpsAdminOverride = (route?: string) => {
  opsAdminOverridesTotal.inc({ route: route ?? 'unknown' })
}

export const countNotificationFailure = (event: string) => {
  notificationFailuresTotal.inc({ event })
}

export const captureRequestMetrics = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (!isHealthCheck(req)) {
    res.on('finish', () => {
      const { azp, audience } = getRequestCaller(req)
      httpRequestsTotal.inc({
        method: req.method,
        route: req.route?.path ?? 'unmatched',
        status_code: String(res.statusCode),
        client: azp ?? audience ?? 'none',
      })
    })
  }
  next()
}

export const createMetricsApp = () => {
  const metricsApp = express()
  metricsApp.disable('x-powered-by')
  metricsApp.get('/metrics', async (_req: Request, res: Response) => {
    res.set('Content-Type', metricsRegistry.contentType)
    res.send(await metricsRegistry.metrics())
  })
  return metricsApp
}
