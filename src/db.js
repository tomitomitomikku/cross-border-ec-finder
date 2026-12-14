const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.warn('[DB] 環境変数 DATABASE_URL が設定されていません。');
}

const isProduction =
  process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isProduction
    ? { rejectUnauthorized: false }
    : process.env.DATABASE_URL?.includes('sslmode=require')
    ? { rejectUnauthorized: false }
    : false
});

// #3841: 待機中の接続でエラー(DB停止・再起動 57P01 など)が起きても
// プロセスを落とさない。pg はこの接続を破棄し、次の要求で新しく接続し直す。
pool.on('error', (err) => {
  console.error('[DB] 待機中の接続でエラーが発生しました(処理は継続します):', err.code || '', err.message);
});

async function initDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS favorites (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        keyword TEXT NOT NULL,
        url TEXT NOT NULL,
        site_name TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (user_id, url)
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS minigame_scores (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game_id TEXT NOT NULL,
        difficulty TEXT NOT NULL DEFAULT 'normal',
        score INTEGER NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (user_id, game_id, difficulty)
      )
    `);

    // 既存テーブルに difficulty カラムが無い場合の保険
    await client.query(`
      ALTER TABLE minigame_scores
      ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'normal'
    `);

    console.log('[DB] PostgreSQL テーブルの初期化が完了しました');
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  initDatabase
};