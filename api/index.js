import worker from '../server/worker.js';
import { LocalD1 } from '../scripts/sqlite-d1.mjs';

let db = null;
function getDb() {
  if (!db) {
    const isVercel = Boolean(process.env.VERCEL);
    const dbPath = isVercel ? '/tmp/wheel.sqlite' : 'work/preview.sqlite';
    db = new LocalD1(dbPath);
  }
  return db;
}

export default async function handler(req, res) {
  try {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers?.host || 'localhost';
    const url = new URL(req.url, `${protocol}://${host}`);

    let body = undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if (req.body !== undefined && req.body !== null) {
        body = typeof req.body === 'object' ? JSON.stringify(req.body) : String(req.body);
      } else if (typeof req[Symbol.asyncIterator] === 'function') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        if (chunks.length) body = Buffer.concat(chunks);
      }
    }

    const headers = new Headers();
    if (req.headers) {
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) {
          if (Array.isArray(value)) {
            for (const v of value) headers.append(key, v);
          } else {
            headers.set(key, String(value));
          }
        }
      }
    }

    const request = new Request(url, {
      method: req.method,
      headers,
      body: body && body.length > 0 ? body : undefined,
    });

    const user = req.headers?.['oai-authenticated-user-id'] || req.headers?.['x-user-id'] || 'vercel-user';
    const result = await worker.fetch(request, {
      DB: getDb(),
      LOCAL_PREVIEW_USER: user,
    });

    res.status(result.status);
    for (const [key, value] of result.headers.entries()) {
      res.setHeader(key, value);
    }
    const arrayBuffer = await result.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (error) {
    console.error('Vercel API error:', error);
    res.status(500).json({ error: error?.message || 'Server error' });
  }
}
