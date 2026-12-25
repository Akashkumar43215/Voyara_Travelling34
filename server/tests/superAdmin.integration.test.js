/** Super admin: only they make admins or block accounts; a block works at once. Throwaway MongoDB. */
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "integration-test-secret-integration-test";
process.env.RATE_LIMIT = "off";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { findMongod, startTestDb } = require("./helpers/testDb");

const binary = findMongod();

test("super admin accounts", { skip: binary ? false : "mongod was not found" }, async (t) => {
  const db = await startTestDb(binary);
  let server;

  t.after(async () => {
    server?.close();
    await mongoose.disconnect();
    await db.stop();
  });
  await mongoose.connect(db.uri);

  const app = require("../app");
  const User = require("../models/User");

  server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

    return { status: response.status, json: await response.json().catch(() => null) };
  };
  const login = async (name) => (await call("POST", "/api/auth/login", { email: `${name}@example.com`, password: "abcdef12" })).json;

  for (const name of ["boss", "adm", "usr"]) await call("POST", "/api/auth/register", { name: `${name} tester`, email: `${name}@example.com`, password: "abcdef12" });
  await User.updateOne({ email: "boss@example.com" }, { role: "super_admin" });
  await User.updateOne({ email: "adm@example.com" }, { role: "admin" });

  const boss = await login("boss");
  const adm = await login("adm");
  const usr = await login("usr");
  const id = (who) => who.data.id;

  assert.equal(boss.data.role, "super_admin");
  assert.equal((await call("GET", "/api/admin/users", null, boss.token)).status, 200, "a super admin also has admin access");

  // a plain admin and a traveller cannot change roles or block anyone
  for (const token of [adm.token, usr.token]) {
    assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/role`, { role: "admin" }, token)).status, 403);
    assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/block`, { blocked: true }, token)).status, 403);
  }

  // the super admin makes and removes admins, but not themselves or another super admin
  assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/role`, { role: "admin" }, boss.token)).json.data.role, "admin");
  assert.equal((await call("GET", "/api/admin/users", null, usr.token)).status, 200, "the new admin has access at once, with the old token");
  assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/role`, { role: "user" }, boss.token)).json.data.role, "user");
  assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/role`, { role: "super_admin" }, boss.token)).status, 400, "super admins are made on the server only");
  assert.equal((await call("PATCH", `/api/admin/users/${id(boss)}/role`, { role: "user" }, boss.token)).status, 400);
  assert.equal((await call("PATCH", `/api/admin/users/${id(boss)}/block`, { blocked: true }, boss.token)).status, 400);
  assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/block`, { blocked: "yes" }, boss.token)).status, 400);

  // blocking works on the token the person already holds, and on login
  assert.equal((await call("GET", "/api/trip-plans/my", null, usr.token)).status, 200);
  assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/block`, { blocked: true }, boss.token)).json.data.blocked, true);
  assert.equal((await call("GET", "/api/trip-plans/my", null, usr.token)).status, 403);
  assert.equal((await call("POST", "/api/auth/login", { email: "usr@example.com", password: "abcdef12" })).status, 403);
  assert.equal((await call("GET", "/api/admin/users", null, boss.token)).json.data.find((u) => u.email === "usr@example.com").blocked, true);

  assert.equal((await call("PATCH", `/api/admin/users/${id(usr)}/block`, { blocked: false }, boss.token)).json.data.blocked, false);
  assert.equal((await call("GET", "/api/trip-plans/my", null, usr.token)).status, 200);

  // a deleted account's token stops working
  await User.deleteOne({ _id: id(usr) });
  assert.equal((await call("GET", "/api/trip-plans/my", null, usr.token)).status, 401);
});
