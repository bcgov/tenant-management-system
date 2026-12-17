import express, { NextFunction, Request, Response } from 'express'
import request from 'supertest'
import {
  countNotificationFailure,
  countOpsAdminOverride,
  countRefusedRequest,
  createMetricsApp,
  captureRequestMetrics,
} from '../common/metrics'

const createApp = () => {
  const app = express()
  app.use(captureRequestMetrics)
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const audience = req.headers['x-test-audience']
    const azp = req.headers['x-test-azp']
    if (typeof audience === 'string') {
      req.decodedJwt = { aud: audience, azp } as Request['decodedJwt']
    }
    next()
  })
  app.get('/v1/health', (_req: Request, res: Response) => {
    res.status(200).json({ apiStatus: 'Healthy' })
  })
  app.get('/v1/tenants/:tenantId', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true })
  })
  app.get('/v1/denied', (_req: Request, res: Response) => {
    res.status(403).json({ ok: false })
  })
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ ok: false })
  })
  return app
}

const readMetrics = async () => {
  const response = await request(createMetricsApp()).get('/metrics')
  return response.text
}

const findCount = (metrics: string, labels: string) => {
  const line = metrics
    .split('\n')
    .find((entry) => entry.startsWith(`http_requests_total{${labels}}`))
  return line ? Number(line.split(' ').pop()) : 0
}

describe('request metrics', () => {
  it('counts a request by route template, status code and client', async () => {
    const labels =
      'method="GET",route="/v1/tenants/:tenantId",status_code="200",client="chefs-frontend"'
    const before = findCount(await readMetrics(), labels)

    await request(createApp())
      .get('/v1/tenants/862c57ac-0b4f-49b8-807a-684370a67859')
      .set('x-test-audience', 'chefs-frontend')

    expect(findCount(await readMetrics(), labels)).toBe(before + 1)
  })

  it('names the client by the app that got the token, not the audience', async () => {
    const labels =
      'method="GET",route="/v1/tenants/:tenantId",status_code="200",client="notify-service-account"'
    const before = findCount(await readMetrics(), labels)

    await request(createApp())
      .get('/v1/tenants/862c57ac-0b4f-49b8-807a-684370a67859')
      .set('x-test-audience', 'tms-audience')
      .set('x-test-azp', 'notify-service-account')

    expect(findCount(await readMetrics(), labels)).toBe(before + 1)
    expect(await readMetrics()).not.toContain('client="tms-audience"')
  })

  it('never puts the real path or its ids into the metrics', async () => {
    await request(createApp()).get('/v1/tenants/secret-tenant-id-123')

    expect(await readMetrics()).not.toContain('secret-tenant-id-123')
  })

  it('counts unknown routes as unmatched with no client', async () => {
    const labels =
      'method="GET",route="unmatched",status_code="404",client="none"'
    const before = findCount(await readMetrics(), labels)

    await request(createApp()).get('/.env')

    expect(findCount(await readMetrics(), labels)).toBe(before + 1)
  })

  it('counts refused requests with their status code', async () => {
    const labels =
      'method="GET",route="/v1/denied",status_code="403",client="none"'
    const before = findCount(await readMetrics(), labels)

    await request(createApp()).get('/v1/denied')

    expect(findCount(await readMetrics(), labels)).toBe(before + 1)
  })

  it('does not count health checks', async () => {
    await request(createApp()).get('/v1/health')

    expect(await readMetrics()).not.toContain('route="/v1/health"')
  })
})

describe('security and email counts', () => {
  const findValue = (metrics: string, line: string) => {
    const match = metrics.split('\n').find((entry) => entry.startsWith(line))
    return match ? Number(match.split(' ').pop()) : 0
  }

  it('counts refusals by reason', async () => {
    const line = 'refused_requests_total{reason="user_mismatch"}'
    const before = findValue(await readMetrics(), line)

    countRefusedRequest('user_mismatch')

    expect(findValue(await readMetrics(), line)).toBe(before + 1)
  })

  it('counts ops admin overrides by route, and unknown when there is none', async () => {
    const known = 'ops_admin_overrides_total{route="/v1/tenants/:tenantId"}'
    const unknown = 'ops_admin_overrides_total{route="unknown"}'
    const metrics = await readMetrics()
    const before = [findValue(metrics, known), findValue(metrics, unknown)]

    countOpsAdminOverride('/v1/tenants/:tenantId')
    countOpsAdminOverride()

    const after = await readMetrics()
    expect(findValue(after, known)).toBe(before[0] + 1)
    expect(findValue(after, unknown)).toBe(before[1] + 1)
  })

  it('counts failed emails by event', async () => {
    const line = 'notification_failures_total{event="user_added_to_tenant"}'
    const before = findValue(await readMetrics(), line)

    countNotificationFailure('user_added_to_tenant')

    expect(findValue(await readMetrics(), line)).toBe(before + 1)
  })
})

describe('metrics endpoint', () => {
  it('serves only the request counts as Prometheus text', async () => {
    const response = await request(createMetricsApp()).get('/metrics')

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('text/plain')
    expect(response.text).toContain('# TYPE http_requests_total counter')
    expect(response.text).not.toContain('process_')
    expect(response.text).not.toContain('nodejs_')
    expect(response.headers['x-powered-by']).toBeUndefined()
  })

  it('serves nothing else', async () => {
    const response = await request(createMetricsApp()).get('/v1/tenants')

    expect(response.status).toBe(404)
  })
})
