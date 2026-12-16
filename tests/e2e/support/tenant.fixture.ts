import {
  expect,
  test as base,
  type BrowserContextOptions,
  type Locator,
  type Page,
  type Request,
  type TestInfo,
} from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { MINISTRIES } from '../../../frontend/src/utils/constants'

export async function selectHealthMinistry(page: Page) {
  await page
    .locator('.v-field')
    .filter({ hasText: 'Ministry/Organization' })
    .click()
  const list = page.getByRole('listbox', { name: /Ministry\/organization/i })
  const options = list.getByRole('option')
  await expect(options.first()).toHaveAttribute(
    'aria-setsize',
    String(MINISTRIES.length),
  )

  // Vuetify mounts only a window of options. Advance through it by position.
  const atPosition = (position: number) =>
    list.locator(`[role="option"][aria-posinset="${position}"]`)
  for (const [index, ministry] of MINISTRIES.entries()) {
    const option = atPosition(index + 1)
    await expect(option).toHaveText(ministry)
    await option.scrollIntoViewIfNeeded()
  }

  const health = MINISTRIES.indexOf('Health') + 1
  for (let position = MINISTRIES.length; position > health; position--) {
    await atPosition(position).scrollIntoViewIfNeeded()
  }
  await list.getByRole('option', { name: 'Health', exact: true }).click()
}

type TenantFixtures = {
  getOrCreateApprovedTenant: (page: Page) => Promise<string>
}

export function sharedPageVideoOptions(
  testInfo: TestInfo,
): BrowserContextOptions {
  if (!process.env.CI) return {}

  // Playwright's video setting only applies to contexts it creates for tests.
  return {
    recordVideo: {
      dir: join(
        testInfo.project.outputDir,
        'videos',
        basename(testInfo.file, '.spec.ts'),
      ),
    },
  }
}

export async function submitIdirSearch(page: Page): Promise<void> {
  const searchResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname.endsWith(
        '/users/bcgovssousers/idir/search',
      ),
    { timeout: 30_000 },
  )
  const [response] = await Promise.all([
    searchResponse,
    page.getByRole('button', { name: 'Search', exact: true }).click(),
  ])
  expect(
    response.ok(),
    `IDIR search returned HTTP ${response.status()}`,
  ).toBeTruthy()
}

export async function openTenantsPage(page: Page): Promise<void> {
  const requestTenantButton = page.getByRole('button', {
    name: 'Request a tenant',
    exact: true,
  })
  if (
    new URL(page.url()).pathname === '/tenants' &&
    (await requestTenantButton.isVisible())
  ) {
    return
  }
  await openAppPage(page, '/tenants', requestTenantButton)
}

export async function openTenantUsersPage(page: Page): Promise<void> {
  const usersLink = page.getByRole('link', {
    name: 'Tenant users',
    exact: true,
  })
  const heading = page.getByRole('heading', {
    name: 'Tenant users',
    exact: true,
  })
  await followTenantLink(page, usersLink, /^\/tenants\/[^/]+\/users$/, heading)
}

export async function openTenantGroupsPage(page: Page): Promise<void> {
  const groupsLink = page.getByRole('link', { name: 'Groups', exact: true })
  const heading = page.getByRole('heading', {
    name: /^(Groups|No groups yet)$/,
  })
  await followTenantLink(
    page,
    groupsLink,
    /^\/tenants\/[^/]+\/groups$/,
    heading,
  )
}

export async function openTenantServicesPage(
  page: Page,
  tenantName: string,
): Promise<void> {
  await openTenantsPage(page)
  const servicesLink = page
    .getByRole('link')
    .filter({ has: page.getByText(tenantName, { exact: true }) })
  // The heading depends on the environment's services and the tenant's roles.
  const heading = page.getByRole('heading', {
    name: /^(Connected services|Add your first connected service|No connected services have been added)$/,
  })
  await followTenantLink(
    page,
    servicesLink,
    /^\/tenants\/[^/]+\/services$/,
    heading,
  )
}

async function followTenantLink(
  page: Page,
  link: Locator,
  expectedPath: RegExp,
  ready: Locator,
): Promise<void> {
  const href = await link.getAttribute('href')
  expect(href).toMatch(expectedPath)
  const destination = new URL(href!, page.url())
  await retryPageOpening(page, destination.href, async (attempt) => {
    if (attempt === 0) {
      await link.click()
    } else {
      // A failed lazy import can be cached until a new document is loaded.
      await page.goto(destination.href)
    }
    await expect(page).toHaveURL(destination.href, { timeout: 15_000 })
    await expect(ready).toBeVisible({ timeout: 15_000 })
  })
}

export async function openAppPage(
  page: Page,
  path: string,
  ready: Locator,
): Promise<void> {
  await retryPageOpening(page, path, async () => {
    await page.goto(path)
    await expect(ready).toBeVisible({ timeout: 15_000 })
  })
}

async function retryPageOpening(
  page: Page,
  destination: string,
  open: (attempt: number) => Promise<void>,
): Promise<void> {
  let startupNetworkFailed = false
  const trackStartupFailure = (request: Request) => {
    const url = new URL(request.url())
    if (
      url.origin === new URL(page.url()).origin &&
      request.method() === 'GET' &&
      ['document', 'script', 'stylesheet', 'fetch', 'xhr'].includes(
        request.resourceType(),
      ) &&
      request.failure()?.errorText === 'net::ERR_EMPTY_RESPONSE'
    ) {
      startupNetworkFailed = true
    }
  }

  page.on('requestfailed', trackStartupFailure)
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      startupNetworkFailed = false
      try {
        await open(attempt)
        // A page can render after catching a failed data load (such as roles).
        // Reload only read requests; never replay form submissions.
        if (startupNetworkFailed) {
          throw new Error(
            `A startup request failed while opening ${destination}`,
          )
        }
        return
      } catch (error) {
        // Retry only connection failures while opening a page, before any writes.
        const navigationFailed =
          error instanceof Error &&
          error.message.includes('net::ERR_EMPTY_RESPONSE')
        if ((!startupNetworkFailed && !navigationFailed) || attempt === 2)
          throw error
      }
    }
  } finally {
    page.off('requestfailed', trackStartupFailure)
  }
}

export const test = base.extend<TenantFixtures>({
  getOrCreateApprovedTenant: async ({}, use, testInfo) => {
    await use(async (page) => {
      testInfo.setTimeout(120_000)
      // Playwright clears outputDir at the start of each run. With workers: 1,
      // both specs reuse this tenant, including after a worker restarts.
      const sharedTenantFile = join(
        testInfo.project.outputDir,
        'shared-tenant.json',
      )
      try {
        const sharedTenant: { name: string } = JSON.parse(
          await readFile(sharedTenantFile, 'utf8'),
        )
        testInfo.annotations.push({
          type: 'tenant',
          description: sharedTenant.name,
        })
        return sharedTenant.name
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      const tenantNameValue = `Test Tenant ${Date.now()}`

      await openTenantsPage(page)
      await page
        .getByRole('button', { name: 'Request a tenant', exact: true })
        .click()
      await page.getByLabel('Name of Tenant').fill(tenantNameValue)
      await expect(page.getByRole('button', { name: 'Cancel' })).toBeEnabled()

      await selectHealthMinistry(page)
      await page
        .getByLabel('Description of Tenant')
        .fill('Test Tenant Description')
      const [createResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname.endsWith('/tenant-requests'),
          { timeout: 30_000 },
        ),
        page.getByRole('button', { name: 'Create tenant request' }).click(),
      ])
      expect(
        createResponse.ok(),
        `Create tenant request returned HTTP ${createResponse.status()}`,
      ).toBeTruthy()
      await expect(page.getByRole('dialog')).toBeHidden({ timeout: 15_000 })
      await openAppPage(
        page,
        '/settings/requests',
        page.getByRole('textbox', { name: 'Search', exact: true }),
      )
      await page
        .getByRole('textbox', { name: 'Search', exact: true })
        .fill(tenantNameValue)
      await page
        .getByRole('row')
        .filter({ hasText: tenantNameValue })
        .getByText('NEW', { exact: true })
        .click()
      const statusField = page.locator('.v-field').filter({
        has: page.locator('label', { hasText: 'Status' }),
      })
      await statusField.locator('.v-field__input').click()
      await expect(page.getByText('Approved', { exact: true })).toBeVisible()
      await page.getByText('Approved', { exact: true }).click()
      await page.getByRole('button', { name: 'Update status' }).click()

      const approvedRequest = page
        .getByRole('row')
        .filter({ hasText: tenantNameValue })
      await expect(approvedRequest).toContainText('APPROVED')

      await mkdir(testInfo.project.outputDir, { recursive: true })
      await writeFile(
        sharedTenantFile,
        JSON.stringify({ name: tenantNameValue }),
        'utf8',
      )
      testInfo.annotations.push({
        type: 'tenant',
        description: tenantNameValue,
      })
      return tenantNameValue
    })
  },
})

export { expect }
