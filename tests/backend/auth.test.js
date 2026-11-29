process.env.NODE_ENV = 'test';
process.env.OTEL_ENABLED = 'false';

const request = require('supertest');
const { initDatabase, closeDatabase } = require('../../backend/src/db/database');
const { createApp } = require('../../backend/src/app');
const { trackedRequest } = require('./apiHelper');

describe('Backend Auth & Health API (Jest)', () => {
  let app;

  beforeAll(async () => {
    await initDatabase(':memory:');
    app = createApp();
  });

  afterAll(() => {
    closeDatabase();
  });

  test('GET /api/health responde 200 con zona horaria CDMX | Desc: Verifica que el servicio backend esté activo y devuelva la marca de tiempo en horario America/Mexico_City.', async () => {
    const res = await trackedRequest(
      request(app).get('/api/health'),
      'GET',
      '/api/health',
      'Healthcheck CDMX'
    );
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.timezone).toBe('America/Mexico_City');
    expect(res.body.timestamp_cdmx).toContain('CDMX');
    expect(res.headers['x-response-time-ms']).toBeDefined();
  });

  test('GET /api/metrics/host devuelve métricas de RAM, CPU, Ancho de Banda y Temperatura | Desc: Comprueba que el recolector de infraestructura exponga CPU %, RAM %, ancho de banda KB/s y temperatura en °C.', async () => {
    const res = await trackedRequest(
      request(app).get('/api/metrics/host'),
      'GET',
      '/api/metrics/host',
      'Host Metrics'
    );
    expect(res.status).toBe(200);
    expect(typeof res.body.cpu_percent).toBe('number');
    expect(typeof res.body.ram_percent).toBe('number');
    expect(typeof res.body.bandwidth_total_kbps).toBe('number');
    expect(typeof res.body.temperature_c).toBe('number');
  });

  test('POST /api/auth/register crea usuario válido y devuelve JWT | Desc: Valida el registro exitoso de un nuevo usuario y la emisión de su token JWT de sesión.', async () => {
    const res = await trackedRequest(
      request(app).post('/api/auth/register').send({
        name: 'Carlos Méndez',
        email: 'carlos.mendez@uteq.edu.mx',
        password: 'Password123!',
      }),
      'POST',
      '/api/auth/register',
      'Registro Exitoso'
    );
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('carlos.mendez@uteq.edu.mx');
    expect(res.body.user.password_hash).toBeUndefined();
  });

  test('POST /api/auth/register rechaza correo duplicado (409) | Desc: Confirma que el sistema impida registrar dos cuentas con el mismo correo electrónico.', async () => {
    const res = await trackedRequest(
      request(app).post('/api/auth/register').send({
        name: 'Carlos Duplicado',
        email: 'carlos.mendez@uteq.edu.mx',
        password: 'Password123!',
      }),
      'POST',
      '/api/auth/register',
      'Registro Duplicado'
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/registrado/i);
  });

  test('POST /api/auth/register valida contraseña corta (400) | Desc: Verifica que el endpoint rechace contraseñas menores a 6 caracteres devolviendo código HTTP 400.', async () => {
    const res = await trackedRequest(
      request(app).post('/api/auth/register').send({
        name: 'Usuario Corto',
        email: 'corto@uteq.edu.mx',
        password: '123',
      }),
      'POST',
      '/api/auth/register',
      'Validación Contraseña'
    );
    expect(res.status).toBe(400);
  });

  test('POST /api/auth/login autentica al administrador semilla (200) | Desc: Comprueba el inicio de sesión con las credenciales institucionales del administrador y verifica el token devuelto.', async () => {
    const res = await trackedRequest(
      request(app).post('/api/auth/login').send({
        email: 'admin@uteq.edu.mx',
        password: 'Admin123!',
      }),
      'POST',
      '/api/auth/login',
      'Login Admin'
    );
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('admin');
  });

  test('POST /api/auth/login rechaza contraseña incorrecta (401) | Desc: Valida que un intento de login con contraseña errónea retorne estado HTTP 401 No Autorizado.', async () => {
    const res = await trackedRequest(
      request(app).post('/api/auth/login').send({
        email: 'admin@uteq.edu.mx',
        password: 'WrongPassword!',
      }),
      'POST',
      '/api/auth/login',
      'Login Fallido'
    );
    expect(res.status).toBe(401);
  });

  test('GET /api/auth/me devuelve perfil del usuario autenticado (200) | Desc: Verifica la validación de token Bearer para recuperar la información del usuario en sesión.', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@uteq.edu.mx', password: 'Admin123!' });

    const res = await trackedRequest(
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`),
      'GET',
      '/api/auth/me',
      'Perfil Autenticado'
    );
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('admin@uteq.edu.mx');
  });
});
