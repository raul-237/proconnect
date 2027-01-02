const { DATABASE_URL } = require('./env');
const { PrismaClient } = require('@prisma/client');

const url = new URL(DATABASE_URL);
if (process.env.VERCEL_ENV === "production" && require("./initialization.json").status === "isolated") {
  url.searchParams.set("schema", "proconnect");
}
module.exports = new PrismaClient({ datasourceUrl: url.href });
