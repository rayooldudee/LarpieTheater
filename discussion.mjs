export const discussionSchema = `
  CREATE TABLE IF NOT EXISTS larp_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL, name TEXT NOT NULL, parent INTEGER REFERENCES larp_comments(id) ON DELETE CASCADE,
    body TEXT NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS larp_comments_title ON larp_comments(title, parent, id);
  CREATE INDEX IF NOT EXISTS larp_comments_author ON larp_comments(name, created);
  CREATE TABLE IF NOT EXISTS larp_comment_votes (
    comment INTEGER NOT NULL REFERENCES larp_comments(id) ON DELETE CASCADE,
    voter TEXT NOT NULL, PRIMARY KEY (comment, voter)
  );
`;

const json = (value, status = 200) => Response.json(value, { status });
const error = (message, status) => json({ error: message }, status);
const identifier = value => Number.isSafeInteger(value) && value > 0;

export async function discussion(sql, request, viewer) {
  const url = new URL(request.url);
  const title = url.pathname.split('/').at(-1);
  if (!/^(movie|tv):\d{1,12}$/.test(title)) return error('Title not found.', 404);
  if (request.method === 'GET') {
    const sort = url.searchParams.get('sort') === 'top' ? 'score DESC, c.id DESC' : 'c.id DESC';
    const page = Math.min(100, Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1));
    const offset = (page - 1) * 12;
    const select = `SELECT c.id, c.name, c.parent, c.body, c.created,
      (SELECT count(*) FROM larp_comment_votes WHERE comment = c.id) AS score,
      EXISTS (SELECT 1 FROM larp_comment_votes WHERE comment = c.id AND voter = ?) AS voted
      FROM larp_comments c`;
    const threads = sql.exec(select + ' WHERE c.title = ? AND c.parent IS NULL ORDER BY ' + sort + ' LIMIT 13 OFFSET ?',
      viewer || '', title, offset).toArray();
    const comments = threads.slice(0, 12).map(thread => ({
      ...thread,
      replies: sql.exec(select + ' WHERE c.parent = ? ORDER BY c.id DESC LIMIT 25', viewer || '', thread.id).toArray().reverse()
    }));
    return json({ comments, more: threads.length > 12, viewer: viewer || null });
  }
  if (!viewer) return error('Sign in to join the discussion.', 401);
  let input;
  try { input = await request.json(); } catch { return error('Invalid comment.', 400); }
  if (input?.action === 'post') {
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    const parent = input.parent ?? null;
    if (!body || body.length > 800) return error('Write a comment of 1–800 characters.', 400);
    if (parent !== null) {
      if (!identifier(parent) || !sql.exec('SELECT 1 FROM larp_comments WHERE id = ? AND title = ? AND parent IS NULL', parent, title).toArray().length) {
        return error('This thread is unavailable.', 404);
      }
      if (sql.exec('SELECT count(*) AS total FROM larp_comments WHERE parent = ?', parent).toArray()[0].total >= 25) {
        return error('This thread has reached its reply limit.', 409);
      }
    }
    const now = Date.now();
    if (sql.exec('SELECT count(*) AS total FROM larp_comments WHERE name = ? AND created > ?', viewer, now - 600000).toArray()[0].total >= 10) {
      return error('You have posted too quickly. Try again in a few minutes.', 429);
    }
    sql.exec('INSERT INTO larp_comments (title, name, parent, body, created) VALUES (?, ?, ?, ?, ?)', title, viewer, parent, body, now);
  } else {
    if (!identifier(input?.id)) return error('Comment not found.', 404);
    const comment = sql.exec('SELECT name FROM larp_comments WHERE id = ? AND title = ?', input.id, title).toArray()[0];
    if (!comment) return error('Comment not found.', 404);
    if (input.action === 'delete') {
      if (comment.name !== viewer) return error('Only the author can delete this comment.', 403);
      sql.exec('DELETE FROM larp_comments WHERE id = ?', input.id);
    } else if (input.action === 'vote') {
      if (input.active === true) sql.exec('INSERT OR IGNORE INTO larp_comment_votes VALUES (?, ?)', input.id, viewer);
      else sql.exec('DELETE FROM larp_comment_votes WHERE comment = ? AND voter = ?', input.id, viewer);
    } else return error('Invalid comment action.', 400);
  }
  return json({ ok: true });
}
