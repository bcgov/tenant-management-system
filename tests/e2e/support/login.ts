
import { expect, type Page } from '@playwright/test'
import { TOTP } from 'otpauth'

export function generateMfaToken(secret: string, timestamp = Date.now()) {
  return new TOTP({ secret, algorithm: 'SHA1', digits: 6, period: 30 })
    .generate({ timestamp })
}

export function formsettings() {
  if (
    !process.env.E2E_IDIR_USERNAME ||
    !process.env.E2E_IDIR_PASSWORD ||
    !process.env.E2E_MFA_CODE
  ) {
    throw new Error('Missing env variables')
  }

  return {
    username: process.env.E2E_IDIR_USERNAME,
    password: process.env.E2E_IDIR_PASSWORD,
    mfaCode: process.env.E2E_MFA_CODE,
  }
}

// Existing real IDIR + MFA login
export async function login(page: Page) {
  const { username, password, mfaCode } = formsettings()

  await page.fill('input[type="email"]', username)
  await page.click('input[type="submit"]')

  await page.fill('input[name="passwd"]', password)
  await page.click('input[type="submit"]')

  const token = generateMfaToken(mfaCode)

  await page.fill('input[name="otc"]', token)
  await page.click('input[type="submit"]')

  const staySignedInButton = page.locator('#idSIButton9')

  // Wait for authentication to complete.
  await Promise.race([
    expect(
      page.getByRole('button', { name: 'User menu' }),
    ).toBeVisible({ timeout: 60_000 }),

    staySignedInButton.waitFor({
      state: 'visible',
      timeout: 60_000,
    }),
  ])

  // Handle Microsoft's Stay signed in prompt if displayed.
  if (await staySignedInButton.isVisible().catch(() => false)) {
    await staySignedInButton.click()
  }

  // Confirm the authenticated CSTAR application has loaded.
  await expect(
    page.getByRole('button', { name: 'User menu' }),
  ).toBeVisible({ timeout: 30_000 })

  // Navigate to tenants, retrying once on failure.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await page.goto('/tenants', {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
      })

      await expect(page).toHaveURL(/\/tenants(?:[?#].*)?$/, {
        timeout: 15_000,
      })

      console.log(`Successfully navigated to /tenants (attempt ${attempt})`)
      return
    } catch (error) {
      if (attempt === 2) {
        throw error
      }

      console.warn(
        'Navigation to /tenants failed. Retrying once...',
      )
    }
  }
}

// Keycloak / mock OIDC E2E login
export async function loginE2E(page: Page) {
  const username = process.env.E2E_KEYCLOAK_USERNAME ?? ''
  const password = process.env.E2E_KEYCLOAK_PASSWORD ?? ''

  if (!username || !password) {
    throw new Error('Missing E2E_KEYCLOAK_USERNAME or E2E_KEYCLOAK_PASSWORD')
  }

  await page.waitForLoadState('domcontentloaded')

  const usernameField = page
    .locator(
      'input[name="username"], input[name="loginfmt"], input[type="email"], input[type="text"], #username, #email',
    )
    .first()

  await expect(usernameField).toBeVisible({ timeout: 30000 })
  await usernameField.fill(username)

  const passwordField = page
    .locator(
      'input[name="password"], input[name="passwd"], input[type="password"], #password',
    )
    .first()

  const nextButton = page
    .getByRole('button', { name: /next|sign in|continue/i })
    .first()

  if (
    !(await passwordField.isVisible()) &&
    (await nextButton.isVisible().catch(() => false))
  ) {
    await nextButton.click()
  }

  await expect(passwordField).toBeVisible({ timeout: 30000 })
  await passwordField.fill(password)

  const submitButton = page
    .getByRole('button', { name: /sign in|sign in with|continue|submit/i })
    .first()

  await expect(submitButton).toBeVisible({ timeout: 30000 })
  await submitButton.click()
}

