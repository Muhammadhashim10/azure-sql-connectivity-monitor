'use strict';

require('dotenv').config();

const express = require('express');
const path = require('path');
const apiRouter = require('./routes/api');
const { closePool } = require('./config/database');

const app = express();
const port = Number.parseInt(process.env.PORT || '3000', 10);

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use('/api', (req, res, next) => {
  const started = Date.now();
  res.once('finish', () => {
    console.log(JSON.stringify({
      event: 'api_request',
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Date.now() - started
    }));
  });
  next();
});
app.use('/api', apiRouter);
app.use(express.static(path.join(__dirname, 'public'), {
  index: 'index.html',
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'The requested resource was not found.' }
  });
});

app.use((err, req, res, next) => {
  // Do not return or log driver details, query text, credentials, or stack traces.
  console.error(JSON.stringify({
    event: 'http_error',
    method: req.method,
    path: req.path,
    errorName: err && err.name ? err.name : 'Error'
  }));
  if (res.headersSent) return next(err);
  const isBadRequest = err && err.status === 400;
  return res.status(isBadRequest ? 400 : 500).json({
    success: false,
    error: {
      code: isBadRequest ? 'BAD_REQUEST' : 'INTERNAL_ERROR',
      message: isBadRequest
        ? 'The request could not be processed.'
        : 'An unexpected server error occurred.'
    }
  });
});

if (require.main === module) {
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Azure SQL Connectivity Monitor listening on port ${port}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received; shutting down.`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = app;
