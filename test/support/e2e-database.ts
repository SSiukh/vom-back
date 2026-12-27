const LOCAL_E2E_DATABASE_URL =
  'mongodb://127.0.0.1:27027/vom-back-e2e?replicaSet=rs0&directConnection=true';

process.env.DATABASE_URL = LOCAL_E2E_DATABASE_URL;
