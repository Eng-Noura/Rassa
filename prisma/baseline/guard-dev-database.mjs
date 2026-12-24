// Safety guard for every destructive database operation of the rebuild.
// A reset is allowed ONLY when the DATABASE_URL clearly points at a development / test database:
//   • NODE_ENV is not "production"
//   • the host is this machine or a local container (loopback, host.docker.internal, or a docker-compose service name)
//   • the database name looks like a development database (dev / test / local / scratch / tmp, or the docker-compose default
//     "steelflow") and does not look like production
// Anything else — including an unparsable URL or an unknown host — is refused. The guard never connects to the database.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal", "db", "postgres"]);
const DEV_NAME = /(dev|test|local|scratch|tmp)/i;
const PROD_NAME = /(prod|live|staging)/i;
/** The database name docker-compose.yml creates for local development. Accepted because the host check already proves it is local. */
const COMPOSE_DEV_DB = "steelflow";

/** @returns {{ ok: boolean, reasons: string[], host: string | null, database: string | null }} */
export function assessDatabaseUrl(urlString, env = process.env) {
  const reasons = [];
  let host = null;
  let database = null;

  if (!urlString) return { ok: false, reasons: ["DATABASE_URL is not set"], host, database };
  if (env.NODE_ENV === "production") reasons.push("NODE_ENV is production");

  let url;
  try {
    url = new URL(urlString);
  } catch {
    return { ok: false, reasons: [...reasons, "DATABASE_URL could not be parsed"], host, database };
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) reasons.push(`unsupported protocol ${url.protocol}`);

  host = url.hostname.toLowerCase();
  database = decodeURIComponent(url.pathname.replace(/^\//, ""));

  if (!LOCAL_HOSTS.has(host)) reasons.push(`host "${host}" is not a local development host`);
  if (!database) reasons.push("no database name in the URL");
  else {
    if (PROD_NAME.test(database)) reasons.push(`database name "${database}" looks like a production database`);
    if (!DEV_NAME.test(database) && database !== COMPOSE_DEV_DB) reasons.push(`database name "${database}" does not look like a development/test database (expected dev, test, local, scratch or tmp in the name, or the docker-compose default "${COMPOSE_DEV_DB}")`);
  }
  return { ok: reasons.length === 0, reasons, host, database };
}

/** Same URL with the password hidden, for logging. */
export function maskDatabaseUrl(urlString) {
  try {
    const u = new URL(urlString);
    if (u.password) u.password = "***";
    return u.toString();
  } catch {
    return "<unparsable>";
  }
}
