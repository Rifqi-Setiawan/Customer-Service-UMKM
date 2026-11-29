# Deployment

Images are built in CI and pulled by the server; nothing is built on the production host.

## Server setup (once, as root)

0. Create `.env` (mode 0600) in that directory with the passwords and token listed in
   `.env.example`; generate them with `openssl rand -hex 24`. Copy `postgres/init-databases.sh` next
   to the compose file. It runs only while the database volume is empty.
1. Create an app directory and copy `compose.prod.yml` into it. It is installed by hand on purpose:
   the repository cannot change how containers run on the server.
2. Install `deploy.sh` as a root-owned script, plus a root-owned wrapper that sets `APP_DIR` and
   `IMAGE_PREFIX` and passes exactly one argument to it.
3. Create a deploy user with a locked password that is **not** in the `docker` group (that group is
   equivalent to root). Allow it to run only the wrapper through `sudo`.
4. Restrict its SSH key:
   `restrict,command="sudo -n /path/to/wrapper \"$SSH_ORIGINAL_COMMAND\"" ssh-ed25519 ...`
5. Point a reverse proxy at `127.0.0.1:3180` (see `caddy.example`).

## Deploying

`deploy.sh <commit sha>` pulls, starts, and checks health. Exit codes: `0` deployed, `2` invalid
argument, `3` failed but the previous version is still serving, `4` failed with no healthy version.

Run the tests with `bash deploy/deploy.test.sh`.
