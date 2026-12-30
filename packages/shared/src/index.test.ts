import { describe, it, expect } from 'vitest';
import { PERMISSION_CODES, DEFAULT_ROLES, loginSchema } from './index';

describe('shared constants', () => {
  it('permission codes are unique', () => {
    expect(new Set(PERMISSION_CODES).size).toBe(PERMISSION_CODES.length);
  });

  it('role templates only reference known permissions', () => {
    const known = new Set<string>(PERMISSION_CODES);
    for (const role of DEFAULT_ROLES) {
      if (role.permissions === 'all') continue;
      for (const p of role.permissions) expect(known.has(p)).toBe(true);
    }
  });

  it('login schema normalizes email', () => {
    const parsed = loginSchema.parse({ email: '  Admin@Rio.Local ', password: 'secret' });
    expect(parsed.email).toBe('admin@rio.local');
  });
});