import { spawn } from 'node:child_process';

export function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

export async function startPlayCli(target) {
  const child = spawn(process.execPath, ['packages/play/play.js', target, '--host', '127.0.0.1', '--port', '0', '--no-open'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = await new Promise((resolveUrl, rejectUrl) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => rejectUrl(new Error(`CLI start timeout: ${stderr}`)), 8000);
    timer.unref();
    child.once('error', rejectUrl);
    child.stdout.on('data', chunk => {
      stdout += chunk.toString('utf8');
      const m = stdout.match(/Open (http:\/\/[^\s]+) to play/);
      if (m) {
        clearTimeout(timer);
        resolveUrl(m[1]);
      }
    });
    child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });
    child.once('exit', code => {
      clearTimeout(timer);
      rejectUrl(new Error(`CLI exited early (${code}): ${stderr}`));
    });
  }).catch(error => {
    child.kill();
    throw error;
  });
  return {
    url,
    stop: async () => {
      if (child.exitCode === null) {
        child.kill('SIGTERM');
        await new Promise(r => child.once('exit', r));
      }
    },
  };
}
