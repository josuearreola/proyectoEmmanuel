process.env.NODE_ENV = 'test';
process.env.OTEL_ENABLED = 'false';

const request = require('supertest');
const { initDatabase, closeDatabase } = require('../../backend/src/db/database');
const { createApp } = require('../../backend/src/app');
const { trackedRequest } = require('./apiHelper');

describe('Backend CRUD Users API (Jest)', () => {
  let app;
  let authToken;
  let createdUserId;

  beforeAll(async () => {
    await initDatabase(':memory:');
    app = createApp();

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@uteq.edu.mx', password: 'Admin123!' });
    authToken = loginRes.body.token;
  });

  afterAll(() => {
    closeDatabase();
  });

  test('GET /api/users bloquea acceso sin token JWT (401) | Desc: Verifica que el middleware de autenticación impida listar usuarios sin un token Bearer válido.', async () => {
    const res = await trackedRequest(
      request(app).get('/api/users'),
      'GET',
      '/api/users',
      'CRUD Sin Token'
    );
    expect(res.status).toBe(401);
  });

  test('GET /api/users lista usuarios iniciales con autenticación (200) | Desc: Confirma la lectura de la colección de usuarios desde SQLite incluyendo los registros semilla.', async () => {
    const res = await trackedRequest(
      request(app).get('/api/users').set('Authorization', `Bearer ${authToken}`),
      'GET',
      '/api/users',
      'Listar Usuarios'
    );
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.users)).toBe(true);
    expect(res.body.users.length).toBeGreaterThanOrEqual(2);
  });

  test('POST /api/users crea un nuevo usuario en el CRUD (201) | Desc: Evalúa el alta de un usuario con rol y estado definidos, comprobando su persistencia en base de datos.', async () => {
    const res = await trackedRequest(
      request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Laura Martínez',
          email: 'laura.martinez@uteq.edu.mx',
          password: 'UserPass123!',
          role: 'user',
          status: 'active',
        }),
      'POST',
      '/api/users',
      'Crear Usuario CRUD'
    );
    expect(res.status).toBe(201);
    expect(res.body.user.id).toBeDefined();
    expect(res.body.user.name).toBe('Laura Martínez');
    createdUserId = res.body.user.id;
  });

  test('GET /api/users/:id obtiene detalle de un usuario específico (200) | Desc: Valida la consulta individual de un usuario recién creado mediante su identificador numérico.', async () => {
    const res = await trackedRequest(
      request(app).get(`/api/users/${createdUserId}`).set('Authorization', `Bearer ${authToken}`),
      'GET',
      `/api/users/${createdUserId}`,
      'Obtener Usuario por ID'
    );
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('laura.martinez@uteq.edu.mx');
  });

  test('GET /api/users?search=Laura filtra usuarios correctamente (200) | Desc: Comprueba el funcionamiento del parámetro de búsqueda por nombre o correo en la API REST.', async () => {
    const res = await trackedRequest(
      request(app).get('/api/users?search=Laura').set('Authorization', `Bearer ${authToken}`),
      'GET',
      '/api/users?search=Laura',
      'Buscar Usuario'
    );
    expect(res.status).toBe(200);
    expect(res.body.users.some((u) => u.id === createdUserId)).toBe(true);
  });

  test('PUT /api/users/:id actualiza nombre, rol y estado del usuario (200) | Desc: Verifica la edición completa de atributos de un usuario existente y la confirmación de cambios.', async () => {
    const res = await trackedRequest(
      request(app)
        .put(`/api/users/${createdUserId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          name: 'Laura Martínez Editada',
          role: 'admin',
          status: 'inactive',
        }),
      'PUT',
      `/api/users/${createdUserId}`,
      'Actualizar Usuario'
    );
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('Laura Martínez Editada');
    expect(res.body.user.role).toBe('admin');
    expect(res.body.user.status).toBe('inactive');
  });

  test('DELETE /api/users/:id elimina usuario existente (200) | Desc: Valida la eliminación definitiva del usuario de prueba y verifica que posteriormente retorne HTTP 404.', async () => {
    const res = await trackedRequest(
      request(app).delete(`/api/users/${createdUserId}`).set('Authorization', `Bearer ${authToken}`),
      'DELETE',
      `/api/users/${createdUserId}`,
      'Eliminar Usuario'
    );
    expect(res.status).toBe(200);
    expect(res.body.deletedId).toBe(createdUserId);

    const checkRes = await trackedRequest(
      request(app).get(`/api/users/${createdUserId}`).set('Authorization', `Bearer ${authToken}`),
      'GET',
      `/api/users/${createdUserId}`,
      'Verificar Eliminación 404'
    );
    expect(checkRes.status).toBe(404);
  });
});
