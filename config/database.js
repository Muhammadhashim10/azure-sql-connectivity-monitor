'use strict';

const sql = require('mssql');

const DEFAULT_LINKED_SERVER = 'VM_SQL_TEST';
let poolPromise;

function getLinkedServerIdentifier() {
  const name = process.env.SQL_LINKED_SERVER || DEFAULT_LINKED_SERVER;
  if (name.length > 128 || !/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name)) {
    const error = new Error('Linked server configuration is invalid.');
    error.code = 'DB_LINKED_SERVER_INVALID';
    throw error;
  }
  return `[${name}]`;
}

function missingConfiguration() {
  return !process.env.SQL_SERVER || !process.env.SQL_USER || !process.env.SQL_PASSWORD;
}

function getPool() {
  if (missingConfiguration()) {
    const error = new Error('Database configuration is incomplete.');
    error.code = 'DB_NOT_CONFIGURED';
    throw error;
  }

  if (!poolPromise) {
    const config = {
      server: process.env.SQL_SERVER,
      port: Number.parseInt(process.env.SQL_PORT || '1433', 10),
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DATABASE || 'CloudDB',
      pool: {
        max: Number.parseInt(process.env.SQL_POOL_MAX || '10', 10),
        min: 0,
        idleTimeoutMillis: 30000
      },
      connectionTimeout: Number.parseInt(process.env.SQL_CONNECTION_TIMEOUT_MS || '5000', 10),
      requestTimeout: Number.parseInt(process.env.SQL_REQUEST_TIMEOUT_MS || '10000', 10),
      options: {
        encrypt: true,
        trustServerCertificate: false,
        enableArithAbort: true
      }
    };

    poolPromise = new sql.ConnectionPool(config)
      .connect()
      .catch((error) => {
        poolPromise = undefined;
        throw error;
      });
  }
  return poolPromise;
}

async function closePool() {
  if (!poolPromise) return;
  try {
    const pool = await poolPromise;
    await pool.close();
  } catch (error) {
    console.error(JSON.stringify({
      event: 'database_pool_shutdown_error',
      errorName: error && error.name ? error.name : 'Error'
    }));
  } finally {
    poolPromise = undefined;
  }
}

function isConfigured() {
  return !missingConfiguration();
}

module.exports = { sql, getPool, closePool, isConfigured, getLinkedServerIdentifier };
