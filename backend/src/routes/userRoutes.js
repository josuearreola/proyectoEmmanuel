const express = require('express');
const {
  listUsers,
  findUserById,
  findUserByEmail,
  createUser,
  updateUser,
  deleteUser,
  sanitizeUser,
} = require('../db/database');
const { authMiddleware } = require('../middleware/authMiddleware');
const { getCdmxTimestamp } = require('../utils/time');

const router = express.Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Todas las rutas de CRUD Users requieren autenticación JWT
router.use(authMiddleware);

/**
 * GET /api/users
 * Lista todos los usuarios (con filtro opcional ?search=)
 */
router.get('/', (req, res) => {
  try {
    const search = req.query.search || '';
    const users = listUsers(search);
    return res.status(200).json({
      total: users.length,
      users,
      timestamp_cdmx: getCdmxTimestamp(),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Error al consultar usuarios.', details: err.message });
  }
});

/**
 * GET /api/users/:id
 * Obtiene un usuario específico por ID.
 */
router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID de usuario inválido.' });
  }
  const user = findUserById(id);
  if (!user) {
    return res.status(404).json({ error: 'Usuario no encontrado.' });
  }
  return res.status(200).json({
    user: sanitizeUser(user),
    timestamp_cdmx: getCdmxTimestamp(),
  });
});

/**
 * POST /api/users
 * Crea un nuevo usuario desde el panel CRUD.
 */
router.post('/', (req, res) => {
  try {
    const { name, email, password, role = 'user', status = 'active' } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ error: 'El nombre es obligatorio (mínimo 2 caracteres).' });
    }
    if (!email || !EMAIL_REGEX.test(String(email).trim())) {
      return res.status(400).json({ error: 'Correo electrónico inválido.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }
    if (findUserByEmail(email)) {
      return res.status(409).json({ error: 'El correo electrónico ya está en uso.' });
    }

    const safeRole = ['admin', 'user'].includes(role) ? role : 'user';
    const safeStatus = ['active', 'inactive'].includes(status) ? status : 'active';

    const user = createUser({
      name: String(name),
      email: String(email),
      password: String(password),
      role: safeRole,
      status: safeStatus,
    });

    return res.status(201).json({
      message: 'Usuario creado correctamente.',
      user,
      timestamp_cdmx: getCdmxTimestamp(),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Error al crear usuario.', details: err.message });
  }
});

/**
 * PUT /api/users/:id
 * Actualiza un usuario existente.
 */
router.put('/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de usuario inválido.' });
    }

    const existing = findUserById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }

    const { name, email, password, role, status } = req.body || {};

    if (name !== undefined && String(name).trim().length < 2) {
      return res.status(400).json({ error: 'El nombre debe tener al menos 2 caracteres.' });
    }
    if (email !== undefined) {
      if (!EMAIL_REGEX.test(String(email).trim())) {
        return res.status(400).json({ error: 'Correo electrónico inválido.' });
      }
      const other = findUserByEmail(email);
      if (other && other.id !== id) {
        return res.status(409).json({ error: 'Otro usuario ya usa ese correo electrónico.' });
      }
    }
    if (password !== undefined && String(password).length > 0 && String(password).length < 6) {
      return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    }

    const safeRole = role !== undefined && ['admin', 'user'].includes(role) ? role : existing.role;
    const safeStatus = status !== undefined && ['active', 'inactive'].includes(status) ? status : existing.status;

    const updated = updateUser(id, {
      name,
      email,
      password,
      role: safeRole,
      status: safeStatus,
    });

    return res.status(200).json({
      message: 'Usuario actualizado correctamente.',
      user: updated,
      timestamp_cdmx: getCdmxTimestamp(),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Error al actualizar usuario.', details: err.message });
  }
});

/**
 * DELETE /api/users/:id
 * Elimina un usuario por ID.
 */
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID de usuario inválido.' });
  }

  const deleted = deleteUser(id);
  if (!deleted) {
    return res.status(404).json({ error: 'Usuario no encontrado.' });
  }

  return res.status(200).json({
    message: 'Usuario eliminado correctamente.',
    deletedId: id,
    timestamp_cdmx: getCdmxTimestamp(),
  });
});

module.exports = router;
