import { randomBytes, scryptSync } from "node:crypto";
const input = [];
for await (const chunk of process.stdin) input.push(chunk);
const password = Buffer.concat(input)
  .toString()
  .replace(/[\r\n]+$/, "");
if (password.length < 12) throw Error("Use at least 12 characters");
const salt = randomBytes(16).toString("hex");
console.log(salt + ":" + scryptSync(password, salt, 64).toString("hex"));
