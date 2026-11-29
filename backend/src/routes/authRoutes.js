const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { findUserByEmail, findUserById, createUser, sanitizeUser } = require('../db/database');
const { authMiddleware, JWT_SECRET } = require('../middleware/authMiddleware');
const { getCdmxTimestamp } = require('../utils/time');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /api/auth/register
 * Registra un nuevo usuario en el sistema.
 */
router.post('/register', (req, res) => {
  try {
    const { name, email, password, role } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ error: 'El nombre es obligatorio (mínimo 2 caracteres).' });
    }
    if (!email || !EMAIL_REGEX.test(String(email).trim())) {
      return res.status(400).json({ error: 'Debe proporcionar un correo electrónico válido.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }

    const existing = findUserByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'El correo electrónico ya se encuentra registrado.' });
    }

    const allowedRoles = ['admin', 'user'];
    const safeRole = allowedRoles.includes(role) ? role : 'user';

    const user = createUser({
      name: String(name),
      email: String(email),
      password: String(password),
      role: safeRole,
      status: 'active',
    });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, name: user.name },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    return res.status(201).json({
      message: 'Usuario registrado exitosamente.',
      token,
      user,
      timestamp_cdmx: getCdmxTimestamp(),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Error interno al registrar usuario.', details: err.message });
  }
});

/**
 * POST /api/auth/login
 * Autentica un usuario existente y devuelve JWT.
 */
router.post('/login', (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({ error: 'Correo y contraseña son obligatorios.' });
    }

    const user = findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }

    const validPassword = bcrypt.compareSync(String(password), user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }

    const safeUser = sanitizeUser(user);
    const token = jwt.sign(
      { id: safeUser.id, email: safeUser.email, role: safeUser.role, name: safeUser.name },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    return res.status(200).json({
      message: 'Inicio de sesión exitoso.',
      token,
      user: safeUser,
      timestamp_cdmx: getCdmxTimestamp(),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Error interno al iniciar sesión.', details: err.message });
  }
});

/**
 * GET /api/auth/me
 * Devuelve el perfil del usuario autenticado actualmente.
 */
router.get('/me', authMiddleware, (req, res) => {
  const user = findUserById(req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'Usuario no encontrado.' });
  }
  return res.status(200).json({
    user: sanitizeUser(user),
    timestamp_cdmx: getCdmxTimestamp(),
  });
});

module.exports = router;
