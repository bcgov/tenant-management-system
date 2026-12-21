import { expect, test as setup } from '@playwright/test'

import { generateMfaToken, login, loginE2E } from '../support/login'

const authFile = 'support/user.json'
const keycloakUrl = new URL(
  process.env.E2E_KEYCLOAK_URL ?? 'http://localhost:8081',
)
const authMode =
  process.env.E2E_AUTH_MODE ??
  (process.env.E2E_KEYCLOAK_USERNAME ? 'keycloak' : 'idir')

setup('generates a Microsoft MFA token for a 10-byte secret', () => {
  // Base32 of "1234567890", matching the length of the existing enrollment.
  expect(generateMfaToken('GEZDGNBVGY3TQOJQ', 59_000)).toBe('263420')
})

setup('authenticate', async ({ page }) => {
  setup.setTimeout(120_000)

  await page.goto('/')

  await page.getByRole('button', { name: 'IDIR' }).click()

  if (authMode === 'keycloak') {
    await expect(page).toHaveURL(
      (url) =>
        url.origin === keycloakUrl.origin &&
        url.pathname === '/realms/standard/protocol/openid-connect/auth' &&
        url.searchParams.get('client_id') === 'cstar-e2e',
    )
    await loginE2E(page)
  } else if (authMode === 'idir') {
    await login(page)
  } else {
    throw new Error(`Unsupported E2E_AUTH_MODE: ${authMode}`)
  }

  // The authenticated header exposes Logout inside the user menu.
  // Wait for its activator before saving the completed OIDC session.
  await expect(
    page.getByRole('button', { name: 'User menu', exact: true }),
  ).toBeVisible({ timeout: 60_000 })
  await page.context().storageState({ path: authFile })
})
