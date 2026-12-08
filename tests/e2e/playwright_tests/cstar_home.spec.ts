import { idirTestUser, configureSsoSearch } from '../support/sso-search'
import {
  test,
  expect,
  openTenantServicesPage,
  openTenantUsersPage,
  submitIdirSearch,
} from '../support/tenant.fixture'

test.beforeEach(async ({ context }) => {
  await configureSsoSearch(context)
})

test.describe('Landing page tests', () => {
  test('Checks the navigation links', async ({ page }) => {
    await expect(
      page.getByRole('link', { name: 'All tenants', exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Request a tenant', exact: true }),
    ).toBeVisible()
  })
  test('Submit tenant request under a Ministry', async ({
    page,
    getOrCreateApprovedTenant,
  }) => {
    const approvedTenantName = await getOrCreateApprovedTenant(page)
    await openTenantServicesPage(page, approvedTenantName)
  })
  test('Checks the tenant users page', async ({ page }) => {
    test.setTimeout(60_000)
    await openTenantUsersPage(page)
    await expect(page).toHaveURL(/\/tenants\/[^/]+\/users$/, {
      timeout: 30_000,
    })
    await expect(
      page.getByRole('heading', { name: 'Tenant users', exact: true }),
    ).toBeVisible()
    await expect(page.getByText('Groups', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Tenant Users' })).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Connected Services' }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Groups' })).toBeVisible()
    const tenantUsersLink = page.getByRole('link', {
      name: 'Tenant Users',
    })
    await expect(tenantUsersLink).toHaveAttribute('aria-current', 'page')
    const rows = page.locator('tr.v-data-table__tr')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('CHEFS')
    await expect(rows.first()).toContainText('Testing')
    await expect(rows.first()).toContainText('chefs.testing@gov.bc.ca')
    // Check that the roles are visible and can be removed
    const roles = ['Service User', 'Tenant Owner', 'User Admin']
    for (const role of roles) {
      await expect(page.getByText(new RegExp(`^${role}$`, 'i'))).toBeVisible()
    }
    const removableRoles = ['Service User', 'User Admin']
    for (const role of removableRoles) {
      await expect(
        page.getByRole('button', {
          name: new RegExp(`^Remove role ${role} for `, 'i'),
        }),
      ).toBeVisible()
    }
    // Tenant Owner cannot be removed
    await expect(
      page.getByRole('button', {
        name: /^Remove role Tenant owner for /i,
      }),
    ).toHaveCount(0)
    // Validate menu button
    await expect(
      page.getByRole('button', {
        name: /^Open menu for CHEFS Testing$/i,
      }),
    ).toBeEnabled()
    const addUserButton = page.getByRole('button', {
      name: 'Add user to tenant',
    })
    await expect(addUserButton).toBeEnabled()
    await addUserButton.click()
  })
  test('Checks the IDIR User search', async ({ page }) => {
    test.setTimeout(60_000)
    await page
      .locator('.v-field')
      .filter({ hasText: 'Search by' })
      .locator('.v-field__input')
      .click()
    const expectedOptions = ['First name', 'Last name', 'Email']
    const options = page.getByRole('listbox').getByRole('option')
    await expect(options).toHaveCount(3)
    for (const option of expectedOptions) {
      await expect(
        page.getByRole('listbox').getByRole('option', {
          name: option,
          exact: true,
        }),
      ).toBeVisible()
    }
    await page.getByRole('option', { name: 'First name', exact: true }).click()
    await page
      .locator('.v-field')
      .filter({ hasText: 'Search text' })
      .locator('.v-field__input')
      .click()
    await expect(
      page.getByRole('button', {
        name: 'Search',
        exact: true,
      }),
    ).toBeDisabled()
    await expect(
      page.getByRole('button', {
        name: 'Cancel',
        exact: true,
      }),
    ).toBeVisible()
    await page.getByLabel('Search text').fill(idirTestUser.firstName)
    await expect(
      page.getByRole('button', {
        name: 'Search',
        exact: true,
      }),
    ).toBeEnabled()
    await expect(
      page.getByRole('button', {
        name: 'Cancel',
        exact: true,
      }),
    ).toBeVisible()
    await submitIdirSearch(page)
    await expect(
      page.getByRole('button', {
        name: 'Cancel',
        exact: true,
      }),
    ).toBeEnabled()
    const secondTable = page.locator('table').nth(1)
    const row = secondTable.getByRole('row').filter({
      has: page.getByRole('cell', {
        name: idirTestUser.email,
        exact: true,
      }),
    })
    await expect(row.locator('td').nth(1)).toHaveText(idirTestUser.firstName)
    await expect(row.locator('td').nth(2)).toHaveText(idirTestUser.lastName)
    await expect(row.locator('td').nth(3)).toHaveText(idirTestUser.email)
    await expect(row.locator('td').nth(4)).toHaveText('IDIR')
    await row.getByRole('checkbox', { name: 'Select row', exact: true }).check()
    const expectedRoles = [
      'Select all',
      'Service User',
      'Tenant Owner',
      'User Admin',
    ]
    for (const role of expectedRoles) {
      await expect(
        page.getByRole('checkbox', {
          name: new RegExp(`^${role}$`, 'i'),
        }),
      ).toBeVisible()
    }
    await expect(
      page.getByRole('button', {
        name: 'Add user',
        exact: true,
      }),
    ).toBeDisabled()
    await expect(
      page.getByRole('button', {
        name: 'Cancel',
        exact: true,
      }),
    ).toBeVisible()
    await page
      .getByRole('checkbox', {
        name: /^Service user$/i,
      })
      .check()
    await expect(
      page.getByRole('button', {
        name: 'Add user',
        exact: true,
      }),
    ).toBeEnabled()
  })
  test('Checks add/remove IDIR user', async ({ page }) => {
    test.setTimeout(90_000)
    const [addResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          /\/tenants\/[^/]+\/users$/.test(new URL(response.url()).pathname),
        { timeout: 30_000 },
      ),
      page.getByRole('button', { name: 'Add user', exact: true }).click(),
    ])
    expect(
      addResponse.ok(),
      `Add user returned HTTP ${addResponse.status()}`,
    ).toBeTruthy()

    const tables = page.locator('table')
    await expect(tables).toHaveCount(1)
    const tenantTable = tables.first()
    const tenantRows = tenantTable.locator('tr.v-data-table__tr')
    await expect(tenantRows).toHaveCount(2)
    const tenantRow = tenantRows.filter({
      has: page.getByRole('cell', {
        name: idirTestUser.email,
        exact: true,
      }),
    })
    await expect(tenantRow.locator('td').nth(0)).toHaveText(
      idirTestUser.firstName,
    )
    await expect(tenantRow.locator('td').nth(1)).toHaveText(
      idirTestUser.lastName,
    )
    await expect(tenantRow.locator('td').nth(2)).toHaveText(idirTestUser.email)
    await expect(tenantRow.locator('td').nth(3)).toContainText('IDIR')
    const rolesCell = tenantRow.locator('td').nth(4)
    await expect(rolesCell).toContainText(/Service user/i)
    // Remove added user
    const menuButton = page.getByRole('button', {
      name: `Open menu for ${idirTestUser.attributes.display_name[0]}`,
    })
    await expect(menuButton).toBeEnabled()
    await menuButton.click()
    await page.getByText('Remove user', { exact: true }).click()
    const cancelButton = page.getByTestId('button-cancel')
    await expect(cancelButton).toBeEnabled()
    const removeButton = page.getByTestId('button-remove')
    await expect(removeButton).toBeEnabled()
    const [removeResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          /\/tenants\/[^/]+\/users\/[^/]+$/.test(
            new URL(response.url()).pathname,
          ),
        { timeout: 30_000 },
      ),
      removeButton.click(),
    ])
    expect(
      removeResponse.ok(),
      `Remove user returned HTTP ${removeResponse.status()}`,
    ).toBeTruthy()
    await expect(tenantRow).toHaveCount(0)

    await expect(tenantRows).toHaveCount(1)
    const updatedTenantRow = tenantRows.nth(0)
    await expect(updatedTenantRow.locator('td').nth(0)).toHaveText('CHEFS')
    await expect(updatedTenantRow.locator('td').nth(1)).toHaveText('Testing')
    await expect(updatedTenantRow.locator('td').nth(2)).toHaveText(
      'chefs.testing@gov.bc.ca',
    )
  })
})
