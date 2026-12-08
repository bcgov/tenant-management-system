import { test, expect } from '@playwright/test'
import { openAppPage } from '../support/tenant.fixture'

test.describe('Landing page tests', () => {
  test('Checks the navigation links', async ({ page }) => {
    await expect(page.getByRole('link', { name: 'all tenants' })).toBeVisible()
    await expect(page.getByText('Request a Tenant')).toBeVisible()
  })

  test('Submit tenant request under a Ministry', async ({ page }) => {
    test.setTimeout(120_000)
    await page.getByText('Request a Tenant').click()

    const tenantName = page.getByLabel('Name of Tenant')
    const tenantNameValue = `Test Tenant ${Date.now()}`

    await tenantName.fill(tenantNameValue)

    await expect(
      page.locator('[data-testid="button-secondary"]'),
    ).toContainText('Cancel')

    await expect(page.getByRole('button', { name: 'Cancel' })).toBeEnabled()

    // Select Ministry list
    await page
      .locator('.v-field')
      .filter({ hasText: 'Ministry/Organization' })
      .click()
    await page
      .locator('[role="listbox"] [role="option"]')
      .filter({ hasText: 'Health' })
      .click()
    const tenantDescription = page.getByLabel('Description of Tenant')

    await tenantDescription.fill('Test Tenant Description')

    await page.getByRole('button', { name: 'Create tenant request' }).click()

    const snackbarTenantRequestSubmitted = page
      .getByRole('alert')
      .filter({ hasText: /tenant request submitted/i })
    await expect(snackbarTenantRequestSubmitted).toBeVisible()
    await snackbarTenantRequestSubmitted
      .getByText(/tenant request submitted/i)
      .click()
    await expect(snackbarTenantRequestSubmitted).toBeHidden()

    const pendingRequestCard = page.locator('.v-card').filter({
      has: page.getByText(tenantNameValue, { exact: true }),
    })
    await expect(
      page.getByRole('heading', { name: 'Pending tenant requests' }),
    ).toBeVisible()
    await expect(
      pendingRequestCard.getByText('Pending Approval', { exact: true }),
    ).toBeVisible()

    await openAppPage(
      page,
      '/settings/requests',
      page.getByRole('heading', { name: 'Tenant requests', exact: true }),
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

    await expect(page.getByText('Rejected', { exact: true })).toBeVisible()
    await page.getByText('Rejected').click()
    const rejectionNotes = page.getByLabel('Rejection Notes')
    await rejectionNotes.fill('Test rejection reason')
    //Reject Tenant request
    await page.getByRole('button', { name: 'Update status' }).click()
    //Check visibility of rejected tenant in the All Tenants list
    await page.getByRole('link', { name: 'all tenants' }).click()
    await expect(page.getByText('Request a Tenant')).toBeVisible()
    await expect(page.getByText(tenantNameValue)).not.toBeVisible()
  })
})
