const { test, expect } = require('@playwright/test');
const { attachApiTelemetry, captureEvidence, loginAsAdmin } = require('./helpers');

test.describe('Gestión CRUD de Usuarios E2E', () => {
  test('Creación de un nuevo usuario desde el modal CRUD (POST /api/users)', async ({
    page,
  }, testInfo) => {
    testInfo.annotations.push({
      type: 'description',
      description:
        'Valida la apertura del modal Nuevo Usuario, el llenado de datos y la inserción visible del nuevo registro en la tabla principal.',
    });

    attachApiTelemetry(page, testInfo.title);
    await loginAsAdmin(page);

    const uniqueId = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const userName = `Miguel Crear ${uniqueId}`;
    const userEmail = `miguel.crear.${uniqueId}@uteq.edu.mx`;

    await page.getByTestId('btn-new-user').click();
    await expect(page.getByTestId('user-modal')).toBeVisible();

    await page.getByTestId('user-name-input').fill(userName);
    await page.getByTestId('user-email-input').fill(userEmail);
    await page.getByTestId('user-password-input').fill('ClaveSegura123');
    await page.getByTestId('user-role-select').selectOption('admin');
    await page.getByTestId('user-status-select').selectOption('active');

    await captureEvidence(page, testInfo, '04-modal-create-user.png', 'Modal de Creación de Usuario');

    await page.getByTestId('modal-save-btn').click();
    await expect(page.getByTestId('user-modal')).toBeHidden();
    await expect(page.getByTestId('users-table')).toContainText(userEmail);
  });

  test('Búsqueda en tiempo real y edición de un usuario existente (PUT /api/users/:id)', async ({
    page,
  }, testInfo) => {
    testInfo.annotations.push({
      type: 'description',
      description:
        'Crea un usuario aislado, lo localiza mediante el buscador del panel, edita su nombre y estado a Inactivo, y verifica que la tabla refleje los cambios.',
    });

    attachApiTelemetry(page, testInfo.title);
    await loginAsAdmin(page);

    const uniqueId = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const originalName = `Elena Original ${uniqueId}`;
    const updatedName = `Elena Editada ${uniqueId}`;
    const userEmail = `elena.${uniqueId}@uteq.edu.mx`;

    // Crear usuario de prueba
    await page.getByTestId('btn-new-user').click();
    await page.getByTestId('user-name-input').fill(originalName);
    await page.getByTestId('user-email-input').fill(userEmail);
    await page.getByTestId('user-password-input').fill('ClaveElena123');
    await page.getByTestId('modal-save-btn').click();
    await expect(page.getByTestId('users-table')).toContainText(userEmail);

    // Filtrar en el buscador
    await page.getByTestId('search-users-input').fill(userEmail);
    const row = page.locator('tbody tr', { hasText: userEmail });
    await expect(row).toHaveCount(1);

    // Editar usuario
    await row.locator('.btn-edit').click();
    await expect(page.getByTestId('user-modal')).toBeVisible();
    await expect(page.getByTestId('modal-title')).toHaveText('Editar Usuario');

    await page.getByTestId('user-name-input').fill(updatedName);
    await page.getByTestId('user-status-select').selectOption('inactive');

    await captureEvidence(page, testInfo, '05-modal-edit-user.png', 'Modal de Edición de Usuario');

    await page.getByTestId('modal-save-btn').click();
    await expect(page.getByTestId('user-modal')).toBeHidden();
    await expect(row).toContainText(updatedName);
    await expect(row).toContainText(/Inactivo/i);
  });

  test('Eliminación de un usuario con modal de confirmación (DELETE /api/users/:id)', async ({
    page,
  }, testInfo) => {
    testInfo.annotations.push({
      type: 'description',
      description:
        'Comprueba el flujo completo de eliminación de un usuario mediante el cuadro de confirmación y verifica que desaparezca del listado CRUD.',
    });

    attachApiTelemetry(page, testInfo.title);
    await loginAsAdmin(page);

    const uniqueId = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const userName = `Roberto Eliminar ${uniqueId}`;
    const userEmail = `roberto.del.${uniqueId}@uteq.edu.mx`;

    await page.getByTestId('btn-new-user').click();
    await page.getByTestId('user-name-input').fill(userName);
    await page.getByTestId('user-email-input').fill(userEmail);
    await page.getByTestId('user-password-input').fill('Eliminar123!');
    await page.getByTestId('modal-save-btn').click();
    await expect(page.getByTestId('users-table')).toContainText(userEmail);

    await page.getByTestId('search-users-input').fill(userEmail);
    const row = page.locator('tbody tr', { hasText: userEmail });
    await expect(row).toHaveCount(1);

    await row.locator('.btn-delete').click();
    await expect(page.getByTestId('delete-modal')).toBeVisible();
    await captureEvidence(page, testInfo, '06-modal-delete-user.png', 'Confirmación de Eliminación de Usuario');

    await page.getByTestId('delete-confirm-btn').click();
    await expect(page.getByTestId('delete-modal')).toBeHidden();
    await expect(page.getByTestId('empty-state')).toBeVisible();
  });
});
