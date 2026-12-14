import express from 'express'
import { Routes } from './routes/routes'
import { config, loadConfig } from './services/config.service'
import rTracer from 'cls-rtracer'
import { requestLoggingMiddleware } from './common/logger.mw'
import { addRequestIdHeader } from './common/request-id-header.mw'
import logger from './common/logger'
import { checkCors } from './common/cors.mw'
import { captureRequestMetrics } from './common/metrics'
import swaggerUi from 'swagger-ui-express'
import { load } from 'js-yaml'
import fs from 'fs'
import path from 'path'

export default class App {
  public app: express.Application
  public routes: Routes = new Routes()

  constructor() {
    loadConfig()
    logger.info(`Logger initialized with level: ${config.logLevel}`)

    this.app = express()
    this.app.set('trust proxy', 'loopback, linklocal, uniquelocal')
    const allowedOrigins = config.allowedOrigins

    this.app.use(rTracer.expressMiddleware())
    this.app.use(addRequestIdHeader)
    this.app.use(requestLoggingMiddleware)
    this.app.use(captureRequestMetrics)

    this.app.use(checkCors(allowedOrigins))

    this.config()

    const swaggerDocument = load(
      fs.readFileSync(path.join(__dirname, 'docs', 'openapi.yaml'), 'utf8'),
    ) as swaggerUi.JsonObject
    this.app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument))

    this.routes.routes(this.app)
  }

  private config(): void {
    this.app.use(express.json())
    this.app.use(express.urlencoded({ extended: false }))
  }
}
