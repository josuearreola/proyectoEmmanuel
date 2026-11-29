const { test, expect } = require('@playwright/test');
const { attachApiTelemetry, captureEvidence } = require('./helpers');

test.describe('Autenticación (Login y Registro) E2E', () => {
  test('Visualización inicial del formulario de Login y rechazo de credenciales inválidas', async ({
    page,
  }, testInfo) => {
    testInfo.annotations.push({
      type: 'description',
      description:
        'Comprueba que la pantalla de Login cargue correctamente, capture evidencia visual y muestre un mensaje de error claro ante credenciales inválidas (HTTP 401).',
    });

    attachApiTelemetry(page, testInfo.title);
    await page.goto('/');

    await expect(page.getByTestId('login-form')).toBeVisible();
    await captureEvidence(page, testInfo, '01-login-view.png', 'Vista de Inicio de Sesión');

    await page.getByTestId('login-email').fill('admin@uteq.edu.mx');
    await page.getByTestId('login-password').fill('ClaveIncorrecta999');
    await page.getByTestId('login-submit').click();

    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-error')).toContainText(/inválidas/i);
  });

  test('Registro de un nuevo usuario y acceso automático al panel principal', async ({
    page,
  }, testInfo) => {
    testInfo.annotations.push({
      type: 'description',
      description:
        'Valida el registro completo de una nueva cuenta desde la pestaña Registrarse, asegurando que el usuario ingrese automáticamente al panel CRUD.',
    });

    attachApiTelemetry(page, testInfo.title);
    await page.goto('/');

    await page.getByTestId('tab-register').click();
    await expect(page.getByTestId('register-form')).toBeVisible();

    const uniqueEmail = `nuevo.e2e.${Date.now()}.${Math.floor(Math.random() * 1000)}@uteq.edu.mx`;
    await page.getByTestId('register-name').fill('Sofía Ramírez E2E');
    await page.getByTestId('register-email').fill(uniqueEmail);
    await page.getByTestId('register-password').fill('Registro123!');
    await page.getByTestId('register-confirm').fill('Registro123!');

    await captureEvidence(page, testInfo, '02-register-view.png', 'Formulario de Registro de Usuario');

    await page.getByTestId('register-submit').click();

    await expect(page.getByTestId('dashboard-view')).toBeVisible();
    await expect(page.getByTestId('current-user-info')).toContainText('Sofía Ramírez E2E');
  });

  test('Inicio de sesión exitoso como Administrador y cierre de sesión seguro', async ({
    page,
  }, testInfo) => {
    testInfo.annotations.push({
      type: 'description',
      description:
        'Verifica el inicio de sesión del usuario administrador, la carga de métricas de servidor (CPU, RAM, ancho de banda y temperatura) y el cierre de sesión seguro.',
    });

    attachApiTelemetry(page, testInfo.title);
    await page.goto('/');

    await page.getByTestId('login-email').fill('admin@uteq.edu.mx');
    await page.getByTestId('login-password').fill('Admin123!');
    await page.getByTestId('login-submit').click();

    await expect(page.getByTestId('dashboard-view')).toBeVisible();
    await expect(page.getByTestId('metric-cpu')).not.toHaveText('--%');
    await expect(page.getByTestId('metric-ram')).not.toHaveText('--%');
    await expect(page.getByTestId('metric-temp')).toContainText('°C');

    await captureEvidence(page, testInfo, '03-dashboard-crud.png', 'Panel CRUD de Usuarios y Telemetría');

    await page.getByTestId('btn-logout').click();
    await expect(page.getByTestId('auth-view')).toBeVisible();
  });
});
