const { Sequelize } = require('sequelize');

require('dotenv').config({ quiet: true });

// En producción los Postgres administrados exigen SSL; en local no.
const usarSSL = process.env.NODE_ENV === 'production' && process.env.DB_SSL !== 'false';

const nombreBase = process.env.NODE_ENV === 'test' ? process.env.DB_NAME_TEST || 'sisges_test' : process.env.DB_NAME;

const sequelize = new Sequelize(nombreBase, process.env.DB_USER, process.env.DB_PASSWORD, {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 5432,
  dialect: 'postgres',
  logging: false,
  dialectOptions: usarSSL
    ? { ssl: { require: true, rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } }
    : {},
});

module.exports = { sequelize };
