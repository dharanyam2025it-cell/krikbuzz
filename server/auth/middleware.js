import { verifyToken } from './crypto.js';

function extractBearer(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function createAuthMiddleware(config, repo) {
  function resolveUser(req) {
    const token = extractBearer(req);
    if (!token) return null;
    const payload = verifyToken(token, config.jwtSecret);
    if (!payload?.sub) return null;
    const user = repo.getUserById(payload.sub);
    return user || null;
  }

  function requireAuth(req, res, next) {
    const user = resolveUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    req.user = user;
    next();
  }

  function optionalAuth(req, _res, next) {
    req.user = resolveUser(req);
    next();
  }

  function requireAdmin(req, res, next) {
    const user = resolveUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }
    req.user = user;
    next();
  }

  return { requireAuth, optionalAuth, requireAdmin };
}
