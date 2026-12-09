// Built with Antigravity IDE
/** Fake values assembled at runtime so no complete secret-like literal is stored. */
const filler = (length: number, seed = "Ab1") => seed.repeat(length).slice(0, length);

export const googleApiKey = () => ["AI", "za", filler(35)].join("");
export const githubToken = (prefix = "p") => ["gh", prefix, "_", filler(36)].join("");
export const githubFineGrainedToken = () => ["github", "_pat_", filler(40)].join("");
export const awsAccessKeyId = () => ["AK", "IA", filler(16, "Q7")].join("");
export const slackToken = () => ["xo", "xb-", filler(24, "12ab")].join("");
export const privateKeyHeader = (type = "RSA ") =>
  ["-----", "BEGIN ", type, "PRIVATE", " KEY", "-----"].join("");
export const fakePassword = () => ["hunter", "2", "hunter"].join("");
