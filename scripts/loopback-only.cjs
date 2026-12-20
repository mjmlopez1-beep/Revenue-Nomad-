// Preload in synthetic test processes only. Reject external requests before DNS,
// including the SDK-independent Stripe startup check in instrumentation.ts.
const net = require("node:net");
const local = host => ["127.0.0.1","localhost","::1","[::1]"].includes(host);
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0] : args;
  const o = first[0];
  const host = typeof o === "object" ? o.host : first[1];
  if (!local(host)) throw Error("Offline sandbox: external socket disabled");
  return connect.apply(this,args);
};
const fetchLocal = globalThis.fetch;
globalThis.fetch = async (input,opts) => {
  const url = new URL(input?.url ?? input);
  if (!local(url.hostname)) throw Error("Offline sandbox: external fetch disabled");
  return fetchLocal(input,{...opts,redirect:"error"});
};
