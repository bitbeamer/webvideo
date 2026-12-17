import { spawn } from 'node:child_process';

export interface AutoOpenCheckOptions {
  open?: boolean;
  noOpen?: boolean;
  env?: NodeJS.ProcessEnv;
  stdoutIsTTY?: boolean;
  platform?: NodeJS.Platform;
}

export interface BrowserOpenCommand {
  command: string;
  args: string[];
}

export interface BrowserOpenResult {
  opened: boolean;
  reason?: string;
}

const CI_ENV_VARS = [
  'CI',
  'GITHUB_ACTIONS',
  'BUILDKITE',
  'CIRCLECI',
  'GITLAB_CI',
  'JENKINS_URL',
  'TF_BUILD',
] as const;

const SSH_ENV_VARS = ['SSH_CONNECTION', 'SSH_CLIENT', 'SSH_TTY'] as const;

function isTruthyEnv(value: string | undefined): boolean {
  if (!value) return false;
  const norm = value.trim().toLowerCase();
  return norm !== '' && norm !== '0' && norm !== 'false';
}

export function shouldAutoOpen(options: AutoOpenCheckOptions): boolean {
  if (options.open && options.noOpen) {
    throw new Error('Cannot combine --open and --no-open');
  }
  if (options.noOpen) return false;
  if (options.open) return true;

  const env = options.env ?? process.env;
  const isTTY = options.stdoutIsTTY ?? Boolean(process.stdout.isTTY);
  const plat = options.platform ?? process.platform;

  if (!isTTY) return false;
  for (const key of CI_ENV_VARS) {
    if (isTruthyEnv(env[key])) return false;
  }
  for (const key of SSH_ENV_VARS) {
    if (env[key] && env[key]!.trim() !== '') return false;
  }
  if (plat === 'linux') {
    const hasDisplay = Boolean(env.DISPLAY?.trim() || env.WAYLAND_DISPLAY?.trim());
    if (!hasDisplay) return false;
  }
  return plat === 'darwin' || plat === 'win32' || plat === 'linux';
}

export function resolveBrowserOpenUrl(boundUrl: string): { openUrl: string; isWildcard: boolean } {
  const parsed = new URL(boundUrl);
  if (parsed.hostname === '0.0.0.0') {
    parsed.hostname = '127.0.0.1';
    return { openUrl: parsed.href, isWildcard: true };
  }
  if (parsed.hostname === '::' || parsed.hostname === '[::]') {
    parsed.hostname = '[::1]';
    return { openUrl: parsed.href, isWildcard: true };
  }
  return { openUrl: parsed.href, isWildcard: false };
}

export function buildBrowserOpenCommand(
  rawUrl: string,
  plat: NodeJS.Platform = process.platform,
): BrowserOpenCommand {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Refusing to open non-HTTP(S) URL: ${rawUrl}`);
  }
  const url = parsed.href;
  if (plat === 'darwin') {
    return { command: 'open', args: [url] };
  }
  if (plat === 'win32') {
    // Pass URL directly to rundll32 without cmd.exe shell interpolation
    return { command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] };
  }
  return { command: 'xdg-open', args: [url] };
}

export function openBrowserUrl(
  rawUrl: string,
  plat: NodeJS.Platform = process.platform,
): Promise<BrowserOpenResult> {
  let cmd: BrowserOpenCommand;
  try {
    cmd = buildBrowserOpenCommand(rawUrl, plat);
  } catch (err) {
    return Promise.resolve({ opened: false, reason: err instanceof Error ? err.message : String(err) });
  }

  return new Promise(resolveResult => {
    let settled = false;
    const finish = (res: BrowserOpenResult) => {
      if (settled) return;
      settled = true;
      resolveResult(res);
    };
    try {
      const child = spawn(cmd.command, cmd.args, {
        stdio: 'ignore',
        detached: true,
        shell: false,
      });
      child.once('error', err => {
        finish({ opened: false, reason: err.message });
      });
      child.once('exit', code => {
        if (code && code !== 0) {
          finish({ opened: false, reason: `${cmd.command} exited with code ${code}` });
        } else {
          finish({ opened: true });
        }
      });
      child.unref();
      const timer = setTimeout(() => finish({ opened: true }), 250);
      timer.unref();
    } catch (err) {
      finish({ opened: false, reason: err instanceof Error ? err.message : String(err) });
    }
  });
}
