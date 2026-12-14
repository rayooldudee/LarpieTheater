import { visibleCosmetics } from './cosmetics.mjs';
const username = /^[a-z0-9_]{3,24}$/;
const reply = (data, status = 200) => Response.json(data, { status });
const error = (message, status = 400) => reply({ error: message }, status);

export const friendsSchema = `
  CREATE TABLE IF NOT EXISTS larp_friend (
    a TEXT NOT NULL, b TEXT NOT NULL, sender TEXT NOT NULL, accepted INTEGER NOT NULL,
    changed INTEGER NOT NULL, PRIMARY KEY (a,b)
  );
  CREATE INDEX IF NOT EXISTS larp_friend_b ON larp_friend(b);
`;

function identities(sql, names, viewer) {
  return names.flatMap(name => {
    const row = sql.exec(`SELECT u.name, p.display, p.public, p.avatar IS NOT NULL AS has_avatar, p.changed
      FROM users u LEFT JOIN profiles p ON p.name = u.name WHERE u.name = ?`, name).toArray()[0];
    if (!row) return [];
    const visible = row.public !== 0 || viewer === name;
    return [{ name, ...visibleCosmetics(sql,name,viewer), display: visible && row.display || name, avatar: visible && row.has_avatar
      ? '/api/profile/' + name + '/avatar?v=' + row.changed : null }];
  });
}

function view(sql, viewer) {
  const rows = sql.exec('SELECT * FROM larp_friend WHERE a = ? OR b = ? ORDER BY changed DESC LIMIT 150', viewer, viewer).toArray();
  const people = identities(sql, rows.map(row => row.a === viewer ? row.b : row.a), viewer);
  const relationships = new Map(rows.map(row => [row.a === viewer ? row.b : row.a, row]));
  return { people: people.map(person => {
    const row = relationships.get(person.name);
    return { ...person, state: row.accepted ? 'friends' : row.sender === viewer ? 'sent' : 'incoming' };
  }) };
}

export async function friends(storage, request, viewer) {
  if (!viewer) return error('Sign in to use Friends.', 401);
  const { sql } = storage;
  const url = new URL(request.url);
  if (url.pathname === '/friends/people') {
    const names = [...new Set((url.searchParams.get('names') || '').split(',').slice(0, 20).filter(name => username.test(name)))];
    return reply({ people: identities(sql, names, viewer) });
  }
  if (request.method === 'GET') return reply(view(sql, viewer));
  let data;
  try { data = await request.json(); } catch { return error('Invalid request.'); }
  const target = typeof data?.target === 'string' ? data.target.trim().toLowerCase().replace(/^@/, '') : '';
  if (!username.test(target) || target === viewer) return error('Enter another Larpie username.');
  const [a, b] = [viewer, target].sort();
  return storage.transactionSync(() => {
    const existing = sql.exec('SELECT * FROM larp_friend WHERE a = ? AND b = ?', a, b).toArray()[0];
    if (data.action === 'request') {
      if (existing) return reply(view(sql, viewer));
      if (!sql.exec('SELECT 1 FROM users WHERE name = ?', target).toArray().length) return error('That username wasn’t found.', 404);
      for (const person of [viewer, target]) {
        if (sql.exec('SELECT count(*) AS total FROM larp_friend WHERE a = ? OR b = ?', person, person).toArray()[0].total >= 150) {
          return error('This friend list is full.', 409);
        }
      }
      sql.exec('INSERT INTO larp_friend VALUES (?, ?, ?, 0, ?)', a, b, viewer, Date.now());
    } else if (data.action === 'accept') {
      if (!existing || existing.sender !== target) return error('No incoming request from this person.', 409);
      sql.exec('UPDATE larp_friend SET accepted = 1, changed = ? WHERE a = ? AND b = ?', Date.now(), a, b);
    } else if (data.action === 'remove') {
      sql.exec('DELETE FROM larp_friend WHERE a = ? AND b = ?', a, b);
    } else return error('Invalid friend action.');
    return reply(view(sql, viewer));
  });
}
