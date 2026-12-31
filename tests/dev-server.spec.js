// `make serve` (serve.py) is the documented way to preview the site.
// It should serve a page that renders like the deployed one. This spec also
// runs the Python unit tests, so `make test` and CI include them.
const {test, expect} = require('./support/fixtures');
const {spawn, spawnSync} = require('node:child_process');
const path = require('node:path');

const REPO = path.join(__dirname, '..');
let server;
let baseUrl;

// Serial, so the tests share one server.
test.describe.configure({mode: 'serial'});

test.describe('local preview server (make serve)', () => {
  test.beforeAll(async () => {
    // Start it exactly as documented. PORT=0 lets serve.py pick a free port,
    // which it prints, so parallel runs never collide.
    // serve.py's settings are removed from the inherited environment, so
    // values exported in the developer's shell do not change the test.
    const env = {...process.env};
    for (const name of ['HOST', 'PORT', 'SRC_DIR', 'ALLOWED_HOSTS']) {
      delete env[name];
    }
    server = spawn('make', ['-s', 'serve', 'HOST=127.0.0.1', 'PORT=0'], {
      cwd: REPO,
      env,
      detached: true, // own process group, so make and python stop together
    });
    let output = '';
    baseUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(
          () => reject(new Error('make serve did not start:\n' + output)),
          15000);
      const onData = (d) => {
        output += d;
        const m = output.match(/Serving at http:\/\/localhost:(\d+)/);
        if (m) {
          clearTimeout(timer);
          resolve(`http://127.0.0.1:${m[1]}`);
        }
      };
      server.stdout.on('data', onData);
      server.stderr.on('data', onData);
      server.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
      server.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`make serve exited with ${code}:\n` + output));
      });
    });
  });

  test.afterAll(() => {
    if (server && server.exitCode === null) {
      process.kill(-server.pid);
    }
  });

  test('serves the page', async ({request}) => {
    const res = await request.get(`${baseUrl}/`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('text/html; charset=utf-8');
  });

  test('the page starts with the doctype, not Jekyll front matter',
      async ({request}) => {
        const res = await request.get(`${baseUrl}/`);
        expect((await res.text()).trimStart().slice(0, 15).toLowerCase())
            .toBe('<!doctype html>');
      });

  test('Liquid defaults are filled in like the Jekyll build',
      async ({request}) => {
        const html = await (await request.get(`${baseUrl}/`)).text();
        expect(html).not.toContain('{{');
        expect(html).toContain('action="#"');
      });

  test('the page renders in standards mode', async ({page}) => {
    await page.goto(`${baseUrl}/`);
    expect(await page.evaluate(() => document.compatMode)).toBe('CSS1Compat');
  });

  test('only answers to local host names', async ({request}) => {
    const res = await request.get(`${baseUrl}/`,
        {headers: {Host: 'evil.example'}});
    expect(res.status()).toBe(403);
  });

  test('the Python unit tests succeed', () => {
    const res = spawnSync('python3',
        ['-m', 'unittest', 'discover', '-s', 'tests', '-p', '*_test.py'],
        {cwd: REPO, encoding: 'utf8'});
    expect(res.status, res.stderr).toBe(0);
  });
});
