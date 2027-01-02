import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const GIB = 1024 ** 3;
export async function buildDiskStatus(directory, statfs = fs.statfs) {
  const disk = await statfs(directory);
  const free = Number(disk.bavail) * Number(disk.bsize),
    total = Number(disk.blocks) * Number(disk.bsize);
  if (!Number.isFinite(free) || free < 0 || !Number.isFinite(total) || total <= 0 || free > total) throw Error('Cannot read the build filesystem capacity.');
  const required = Math.max(8 * GIB, Math.ceil(total * 0.1)),
    warning = required + Math.max(4 * GIB, Math.ceil(total * 0.05));
  return { free, required, warning };
}
export function forecastBuild(disk, samples) {
  const peak = Math.max(GIB, Math.ceil(1.25 * Math.max(0, ...samples)));
  const minimum = disk.required + peak;
  return { ...disk, peak, minimum, shortfall: Math.max(0, minimum - disk.free) };
}
async function size(directory) {
  if (!directory) return null;
  try {
    if ((await fs.realpath(directory)) !== directory) return null;
    const { stdout } = await promisify(execFile)('/usr/bin/du', ['-sx', '--block-size=1', '--', directory], { timeout: 20000, maxBuffer: 8192 });
    const bytes = Number(stdout.split(/\s/)[0]);
    return Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : null;
  } catch {
    return null;
  }
}
export async function buildForecast(directory, versions) {
  const samples = [];
  for (const version of new Set(versions)) {
    const bytes = await size(version);
    if (bytes !== null) samples.push(bytes);
  }
  const estimate = forecastBuild(await buildDiskStatus(directory), samples);
  const projects =
    estimate.free < Math.max(estimate.warning, estimate.minimum)
      ? { team: await size(path.join(directory, 'releases')), host: await size('/srv/smena-host/releases') }
      : undefined;
  console.log(JSON.stringify({ buildDiskBytes: { ...estimate, samples, projects } }));
  return estimate;
}
export async function assertBuildDisk(directory, statfs = fs.statfs) {
  const disk = await buildDiskStatus(directory, statfs);
  if (disk.free < disk.required)
    throw Object.assign(Error('Insufficient build disk space. Keep at least 8 GiB and 10% free; review retained releases.'), { code: 'BUILD_DISK_LOW' });
  return disk;
}
export function buildInvocation(stage, program, args, env) {
  if (!path.isAbsolute(stage) || !path.isAbsolute(program) || !/^[a-zA-Z0-9/_.-]+$/.test(stage + program)) throw Error('Unsafe build path.');
  if (Object.keys(env).some(key => !['PATH', 'LANG', 'HOME', 'NODE_OPTIONS', 'VERCEL_GIT_COMMIT_SHA'].includes(key)))
    throw Error('Build environment must not contain production credentials.');
  return [
    '--quiet',
    '--wait',
    '--pipe',
    '--collect',
    '--unit=smena-build-' + randomUUID(),
    '--property=User=smena-build',
    '--property=Group=smena-build',
    '--property=WorkingDirectory=' + stage,
    '--property=MemoryHigh=2500M',
    '--property=MemoryMax=3G',
    '--property=MemorySwapMax=512M',
    '--property=CPUQuota=300%',
    '--property=TasksMax=256',
    '--property=RuntimeMaxSec=2700',
    '--property=KillMode=control-group',
    '--property=NoNewPrivileges=true',
    '--property=PrivateTmp=true',
    '--property=ProtectHome=true',
    '--property=ProtectSystem=strict',
    '--property=ReadWritePaths=' + stage + ' /var/lib/smena-build',
    ...Object.entries(env).map(([key, value]) => '--setenv=' + key + '=' + value),
    '--',
    program,
    ...args,
  ];
}
