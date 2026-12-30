"""Validate all runner outputs. Only index immutable, re-downloaded release assets."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

TARGETS = tuple(f'{system}-{arch}' for system in ('linux', 'macos', 'windows')
                for arch in ('x64', 'arm64'))
INDEX = Path('echo-plugins.json')


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def architecture(data):
    if data[:4] == b'\x7fELF' and data[4:6] == b'\x02\x01':
        return {62: 'linux-x64', 183: 'linux-arm64'}.get(int.from_bytes(data[18:20], 'little'))
    if data[:4] == b'\xcf\xfa\xed\xfe':
        return {0x1000007: 'macos-x64', 0x100000c: 'macos-arm64'}.get(int.from_bytes(data[4:8], 'little'))
    if data[:2] == b'MZ':
        pe = int.from_bytes(data[60:64], 'little')
        if data[pe:pe+4] == b'PE\0\0':
            return {0x8664: 'windows-x64', 0xaa64: 'windows-arm64'}.get(int.from_bytes(data[pe+4:pe+6], 'little'))
    return None


def inspect(path, expected, target):
    check(0 < path.stat().st_size <= 64 << 20, path.name)
    with zipfile.ZipFile(path) as package:
        files = package.infolist()
        check(sum(f.file_size for f in files) <= 64 << 20, 'Oversize package')
        names = ['manifest.json', expected['entry'], *expected['files']]
        check(sorted(package.namelist()) == sorted(names), 'Unexpected file list: ' + path.name)
        check(json.loads(package.read('manifest.json')) == expected, 'Manifest mismatch: ' + path.name)
        check(package.testzip() is None and package.read(expected['entry']), 'Invalid ZIP or entry')
        if target:
            check(architecture(package.read('native/helper')) == target, 'Wrong helper: ' + path.name)


def plan(folder, base):
    sources = read('plugins.json')['plugins']
    previous = {p['id']: p for p in read(INDEX)['plugins']}
    inventory = {}
    for target in TARGETS:
        root = folder / ('packages-' + target)
        rows = read(root / INDEX)['plugins']
        for row in rows:
            key = (target, row['id'])
            check(key not in inventory, 'Duplicate candidate')
            inventory[key] = row
    uploads, result = [], []
    for item in sources:
        if 'repo' in item:
            result.append(item)
            continue
        directory = Path(item['path'])
        src = read(directory / 'manifest.json')
        pid, build = src['id'], src['build']
        check(pid == item['id'] and re.fullmatch(r'[a-z][a-z0-9.-]+', pid), 'Invalid ID')
        check(type(build) is int and 0 < build < 2**53, 'Invalid build')
        native = 'process' in src['requires']
        targets = TARGETS if native else ('linux-x64',)
        links, packages = {}, []
        for target in targets:
            row = inventory.pop((target, pid))
            dist = row.pop('distribution')
            expected = dict(src)
            if native:
                expected.update(platforms=[target], files=[*src['files'], 'native/helper'])
                check(list(dist['targets']) == [target], 'Unexpected target')
                dist = dist['targets'][target]
            name = pid + ('-' + target if native else '') + '.echomod'
            path = folder / ('packages-' + target) / name
            check(row == expected and dist['artifact'] == name, 'Bad candidate ' + name)
            inspect(path, expected, target if native else None)
            sha = digest(path)
            check(dist['sha256'] == sha, 'Digest mismatch: ' + name)
            links[target] = {'artifact': base + '/' + name, 'sha256': sha}
            packages.append(path)
        old = previous.get(pid)
        if old:
            check(build >= old['build'], 'Downgrade: ' + pid)
            if build == old['build']:
                check(src['version'] == old['version'], 'Increment build for ' + pid)
                result.append(old)
                continue
        listing = dict(src)
        if native:
            listing.update(platforms=list(TARGETS), distribution={'targets': links})
        else:
            listing['distribution'] = links['linux-x64']
        if src.get('icon'):
            listing['icon'] = base.replace('https://github.com/', 'https://raw.githubusercontent.com/').split('/releases/')[0] + '/main/' + directory.as_posix() + '/' + src['icon']
        result.append(listing)
        uploads.extend(packages)
    check(not inventory, 'Unexpected candidates')
    return {'schemaVersion': 2, 'plugins': result}, uploads


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def publish(index, paths, tag, sha):
    check(os.environ['GITHUB_REF'] == 'refs/heads/main', 'Publish from main only')
    check(run('git', 'ls-remote', 'origin', 'refs/heads/main').split()[0] == sha,
          'Main changed during build. Publish the newer revision.')
    if paths:
        sums = Path('SHA256SUMS')
        sums.write_text(''.join(f'{digest(p)}  {p.name}\n' for p in paths), encoding='utf8')
        run('gh', 'release', 'create', tag, '--draft', '--target', sha, '--title', 'Noxus Plugins · ' + tag,
            '--notes', 'Source: ' + sha + '\n\n' + '\n'.join(
                f"- {r['name']} {r['version']} (build {r['build']})"
                for r in index['plugins'] if any(p.name.startswith(r['id'] + '.') or
                p.name.startswith(r['id'] + '-') for p in paths)), *paths, sums)
        run('gh', 'release', 'edit', tag, '--draft=false')
        with tempfile.TemporaryDirectory() as tmp:
            run('gh', 'release', 'download', tag, '--dir', tmp)
            for p in [*paths, sums]:
                check(digest(Path(tmp) / p.name) == digest(p), 'Release mismatch: ' + p.name)
    if index == read(INDEX):
        print('No new builds')
        return
    INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    run('git', 'config', 'user.name', 'github-actions[bot]')
    run('git', 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    run('git', 'add', '--', INDEX)
    run('git', 'commit', '-m', '更新已通过下载校验的官方插件源 ' + tag, '--', INDEX)
    run('git', 'push', 'origin', 'HEAD:refs/heads/main')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['verify', 'publish'])
    parser.add_argument('folder', type=Path)
    args = parser.parse_args()
    env = os.environ
    tag = 'plugins-' + env.get('GITHUB_RUN_ID', 'local') + '-' + env.get('GITHUB_RUN_ATTEMPT', '1')
    repo = env.get('GITHUB_REPOSITORY', 'hoowhoami/NoxusPlugins')
    index, paths = plan(args.folder, f'https://github.com/{repo}/releases/download/{tag}')
    print(f'Verified {len(index["plugins"])} entries, {len(paths)} new packages')
    if args.action == 'publish':
        publish(index, paths, tag, env['GITHUB_SHA'])
