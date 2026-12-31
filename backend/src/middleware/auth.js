const jwt = require('jsonwebtoken');
const { ROLES } = require('../constants/roles');

function readToken(req) {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
}

function authenticate(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authorization token is required' });
  }
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'secret_key');
    return next();
  } catch (error) {
    return res.status(401).json({ error: 'Сессия истекла, войдите снова' });
  }
}

function optionalAuthenticate(req, res, next) {
  const token = readToken(req);
  if (!token) return next();
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'secret_key');
  } catch (error) {
    req.user = null;
  }
  return next();
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
    if (!allowedRoles.includes(req.user.roleId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    return next();
  };
}

const clientOnly = authorize(ROLES.CLIENT);
const adminOnly = authorize(ROLES.ADMIN);
const clientOrAdmin = authorize(ROLES.CLIENT, ROLES.ADMIN);

module.exports = {
  authenticate,
  optionalAuthenticate,
  authorize,
  clientOnly,
  adminOnly,
  clientOrAdmin
};
