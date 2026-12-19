950. **A test server takes the port it is given** (`a-test-server-takes-the-port-it-is-given`). A server a test or
   script starts and keeps open listens on port 0 and reads the port back from `server.address()`, never a fixed
   number or one picked with `Math.random()`: test files run in parallel `node --test` processes on a machine where
   other runs hold ports too, so any port chosen before binding can already be taken. A port that must be free after
   its probe closes (a harness daemon) comes from `freePort` (`scripts/free-port.mjs`, below the ephemeral range).
   Same family as invariant 943 (`a-shared-file-is-written-whole`): each parallel process gets its own resource,
   never a guessed shared one. 2026-12-16 (#915's verify, CI only): `tests/daemon-clients.test.ts` bound
   `20000 + random * 20000` and failed with `listen EADDRINUSE 127.0.0.1:35058`. Guarded by
   `tests/free-port.test.ts` ("no test or script listens on a fixed or random port").
