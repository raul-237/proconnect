const { DATABASE_URL } = require('./env');
const { PrismaClient } = require('@prisma/client');

module.exports = new PrismaClient({ datasourceUrl: DATABASE_URL });
