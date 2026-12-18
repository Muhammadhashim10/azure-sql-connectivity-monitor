'use strict';

const express = require('express');
const { getPool, isConfigured, getLinkedServerIdentifier } = require('../config/database');

const router = express.Router();

function safeLog(event, details) {
  console.log(JSON.stringify({ event, ...details }));
}

function publicDatabaseError(error) {
  if (error && error.code === 'DB_NOT_CONFIGURED') {
    return {
      status: 503,
      code: 'DATABASE_NOT_CONFIGURED',
      message: 'Database access is not configured on this application.'
    };
  }
  if (error && error.code === 'DB_LINKED_SERVER_INVALID') {
    return {
      status: 503,
      code: 'DATABASE_CONFIGURATION_INVALID',
      message: 'Linked server configuration is invalid.'
    };
  }
  return {
    status: 503,
    code: 'DATABASE_UNAVAILABLE',
    message: 'The requested database is currently unavailable.'
  };
}

async function timedQuery(label, query) {
  const started = Date.now();
  try {
    const pool = await getPool();
    const result = await pool.request().query(query);
    const durationMs = Date.now() - started;
    safeLog('database_query', { target: label, outcome: 'success', durationMs });
    return { result, durationMs };
  } catch (error) {
    const durationMs = Date.now() - started;
    safeLog('database_query', {
      target: label,
      outcome: 'failure',
      durationMs,
      errorName: error && error.name ? error.name : 'Error',
      errorCode: error && error.code ? String(error.code).slice(0, 40) : 'UNKNOWN'
    });
    throw error;
  }
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

router.get('/health', (req, res) => {
  res.json({
    success: true,
    data: {
      status: 'healthy',
      service: 'api',
      databaseConfigured: isConfigured(),
      checkedAt: new Date().toISOString()
    }
  });
});

router.get('/cloud', asyncRoute(async (req, res) => {
  const started = Date.now();
  try {
    const { result, durationMs } = await timedQuery(
      'managed-instance',
      'SELECT * FROM [CloudDB].[dbo].[Employees];'
    );
    res.json({
      success: true,
      data: { source: 'Managed Instance', employees: result.recordset, count: result.recordset.length },
      durationMs,
      checkedAt: new Date().toISOString()
    });
  } catch (error) {
    const failure = publicDatabaseError(error);
    res.status(failure.status).json({
      success: false,
      error: { code: failure.code, message: failure.message },
      durationMs: Date.now() - started,
      checkedAt: new Date().toISOString()
    });
  }
}));

router.get('/vm', asyncRoute(async (req, res) => {
  const started = Date.now();
  try {
    const { result, durationMs } = await timedQuery(
      'vm-linked-server',
      `SELECT * FROM ${getLinkedServerIdentifier()}.[LocalDB].[dbo].[Employees];`
    );
    res.json({
      success: true,
      data: { source: 'VM SQL (linked server)', employees: result.recordset, count: result.recordset.length },
      durationMs,
      checkedAt: new Date().toISOString()
    });
  } catch (error) {
    const failure = publicDatabaseError(error);
    res.status(failure.status).json({
      success: false,
      error: { code: failure.code, message: failure.message },
      durationMs: Date.now() - started,
      checkedAt: new Date().toISOString()
    });
  }
}));

router.get('/employees', asyncRoute(async (req, res) => {
  try {
    const { result, durationMs } = await timedQuery(
      'combined',
      `SELECT *, N'Managed Instance' AS [Source]
       FROM [CloudDB].[dbo].[Employees]
       UNION ALL
       SELECT *, N'VM SQL' AS [Source]
       FROM ${getLinkedServerIdentifier()}.[LocalDB].[dbo].[Employees];`
    );
    res.json({
      success: true,
      data: { employees: result.recordset, count: result.recordset.length },
      durationMs,
      checkedAt: new Date().toISOString()
    });
  } catch (error) {
    const failure = publicDatabaseError(error);
    res.status(failure.status).json({
      success: false,
      error: { code: failure.code, message: failure.message }
    });
  }
}));

router.get('/status', asyncRoute(async (req, res) => {
  const targets = [
    {
      name: 'managedInstance',
      label: 'managed-instance',
      query: () => 'SELECT TOP (1) 1 AS [reachable] FROM [CloudDB].[dbo].[Employees];'
    },
    {
      name: 'vmSql',
      label: 'vm-linked-server',
      query: () => `SELECT TOP (1) 1 AS [reachable] FROM ${getLinkedServerIdentifier()}.[LocalDB].[dbo].[Employees];`
    }
  ];

  const checks = await Promise.all(targets.map(async (target) => {
    const started = Date.now();
    let query;
    try {
      query = target.query();
    } catch (error) {
      if (!error || error.code !== 'DB_LINKED_SERVER_INVALID') throw error;
      safeLog('database_check', {
        target: target.label,
        outcome: 'invalid_configuration'
      });
      return {
        name: target.name,
        status: 'unconfigured',
        responseTimeMs: null,
        message: 'Linked server configuration is invalid.'
      };
    }
    if (!isConfigured()) {
      return {
        name: target.name,
        status: 'unconfigured',
        responseTimeMs: null,
        message: 'Database credentials are not configured.'
      };
    }
    try {
      const pool = await getPool();
      await pool.request().query(query);
      const responseTimeMs = Date.now() - started;
      safeLog('database_check', { target: target.label, outcome: 'success', durationMs: responseTimeMs });
      return { name: target.name, status: 'connected', responseTimeMs };
    } catch (error) {
      if (error && error.code === 'DB_LINKED_SERVER_INVALID') {
        safeLog('database_check', {
          target: target.label,
          outcome: 'invalid_configuration'
        });
        return {
          name: target.name,
          status: 'unconfigured',
          responseTimeMs: null,
          message: 'Linked server configuration is invalid.'
        };
      }
      const responseTimeMs = Date.now() - started;
      safeLog('database_check', {
        target: target.label,
        outcome: 'failure',
        durationMs: responseTimeMs,
        errorName: error && error.name ? error.name : 'Error',
        errorCode: error && error.code ? String(error.code).slice(0, 40) : 'UNKNOWN'
      });
      return {
        name: target.name,
        status: 'unavailable',
        responseTimeMs,
        message: 'The database target could not be reached.'
      };
    }
  }));

  const connectedCount = checks.filter((check) => check.status === 'connected').length;
  const status = connectedCount === checks.length
    ? 'connected'
    : connectedCount > 0
      ? 'partial'
      : checks.some((check) => check.status === 'unconfigured') ? 'unconfigured' : 'unavailable';
  res.json({
    success: true,
    data: {
      application: 'healthy',
      databases: status,
      targets: checks,
      checkedAt: new Date().toISOString()
    }
  });
}));

module.exports = router;
