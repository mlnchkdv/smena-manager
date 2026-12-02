import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildDiskStatus } from './build-resources.mjs';

export async function hostMemory({ platform = process.platform, read = fs.readFile, total = os.totalmem(), free = os.freemem } = {}) {
  if (platform !== 'linux') return { available: free(), total };
  try {
    const text = await read('/proc/meminfo', 'utf8');
    const kb = Number(text.match(/^MemAvailable:\s+(\d+)\s+kB$/m)?.[1]);
    if (!Number.isSafeInteger(kb) || kb < 0 || kb * 1024 > total) throw Error('Unknown available memory.');
    return { available: kb * 1024, total };
  } catch {
    return { available: null, total };
  }
}

export async function probeMonitor({ secret, fetcher = fetch, disk = () => fs.statfs('/srv/smena-manager'), memory = hostMemory }) {
  if (!secret || secret.length < 32) throw Error('Configure a dedicated MONITOR_SECRET.');
  const issues = [];
  for (const route of ['health', 'monitor/readiness']) {
    try {
      const response = await fetcher('http://127.0.0.1:3001/api/' + route, {
        redirect: 'error',
        signal: AbortSignal.timeout(90000),
        headers: route === 'health' ? {} : { Authorization: 'Bearer ' + secret },
      });
      const text = await response.text();
      if (text.length > 65536) throw Error('Invalid monitor response.');
      const body = JSON.parse(text);
      if (!response.ok || body.status !== (route === 'health' ? 'ok' : 'ready')) issues.push(route === 'health' ? 'process_unavailable' : 'readiness_degraded');
      for (const code of body.issues || []) if (typeof code === 'string' && /^[a-z_]{1,40}$/.test(code)) issues.push(code);
    } catch {
      issues.push(route === 'health' ? 'process_unavailable' : 'readiness_unavailable');
    }
  }
  const space = await buildDiskStatus('/srv/smena-manager', disk).catch(() => null);
  if (!space) issues.push('disk_unknown');
  else if (space.free < space.required) issues.push('disk_low');
  else if (space.free < space.warning) issues.push('disk_build_headroom_low');
  const ram = await memory();
  if (!Number.isFinite(ram.available) || !Number.isFinite(ram.total) || ram.total <= 0) issues.push('memory_unknown');
  else if (ram.available < 256 * 1024 ** 2 || ram.available / ram.total < 0.03) issues.push('memory_low');
  return { at: new Date().toISOString(), ok: !issues.length, issues: [...new Set(issues)], diskAvailableBytes: space?.free ?? null };
}
export async function publishMonitorHeartbeat(result, endpoint, fetcher = fetch) {
  if (!endpoint) return;
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Configure an HTTPS monitor receiver.');
  const response = await fetcher(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service: 'smena.team',
      at: result.at,
      ok: result.ok,
      issues: result.issues,
      runbook: 'https://github.com/mlnchkdv/smena-manager/blob/main/deploy/vps/README.md#independent-operational-monitor--независимый-мониторинг',
    }),
  });
  if (!response.ok) throw Error('External monitor receiver did not acknowledge the heartbeat.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const result = await probeMonitor({ secret: process.env.MONITOR_SECRET });
    const file = '/var/lib/smena-manager/monitor-last-run.json';
    await fs.writeFile(file + '.tmp', JSON.stringify(result) + '\n', { mode: 0o600 });
    await fs.rename(file + '.tmp', file);
    console.log(JSON.stringify(result));
    await publishMonitorHeartbeat(result, process.env.MONITOR_HEARTBEAT_URL);
    if (!result.ok) process.exitCode = 1;
  } catch {
    console.error('Independent monitor failed. Inspect configuration and local service journals.');
    process.exitCode = 1;
  }
}
