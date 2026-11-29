const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'uteq_super_secret_jwt_key_2026';

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'No autorizado. Se requiere token Bearer.',
    });
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({
      error: 'Token inválido o expirado.',
    });
  }
}

module.exports = {
  authMiddleware,
  JWT_SECRET,
};
