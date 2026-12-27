import { Router } from 'express';
import { hashPassword, signToken, verifyPassword } from '../auth/crypto.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRouter({ config, repo, auth }) {
  const router = Router();

  router.post('/signup', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || '').trim();

    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    }

    const existing = repo.getUserByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Security: signup ALWAYS creates a 'fan' role — ignore any client-provided role
    const passwordHash = hashPassword(password);
    const user = repo.createUser({ email, name, passwordHash, role: 'fan' });
    const token = signToken(
      { sub: user.id, email: user.email, name: user.name, role: user.role },
      config.jwtSecret,
      config.jwtExpiresHours
    );

    return res.status(201).json({ token, user });
  });

  router.post('/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const record = repo.getUserByEmail(email);
    if (!record || !verifyPassword(password, record.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: record.role,
      created_at: record.created_at,
    };

    const token = signToken(
      { sub: user.id, email: user.email, name: user.name, role: user.role },
      config.jwtSecret,
      config.jwtExpiresHours
    );

    return res.json({ token, user });
  });

  router.get('/me', auth.requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
