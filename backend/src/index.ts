import App from './app'
import logger from './common/logger'
import { config } from './services/config.service'
import { createMetricsApp } from './common/metrics'

const app = new App().app
const port = config.port
app.listen(port, () => {
  logger.info(`TMS API is now available on port: ${port}`)
  logger.info(`TMS API docs available at http://localhost:${port}/docs`)
})

createMetricsApp().listen(config.metricsPort, () => {
  logger.info(`TMS API metrics available on port: ${config.metricsPort}`)
})
