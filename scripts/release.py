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


def sources():
    previous = {row['id']: row for row in read(INDEX)['plugins']}
    for item in read('plugins.json')['plugins']:
        if 'repo' in item:
            yield item, None, None
            continue
        directory = Path(item['path'])
        src = read(directory / 'manifest.json')
        pid, build = src['id'], src['build']
        check(pid == item['id'] and re.fullmatch(r'[a-z][a-z0-9.-]+', pid), 'Invalid ID')
        check(type(build) is int and 0 < build < 2**53, 'Invalid build')
        old = previous.get(pid)
        if old:
            check(build >= old['build'], 'Downgrade: ' + pid)
            if build == old['build']:
                check(src['version'] == old['version'], 'Increment build for ' + pid)
        yield src, directory, old


def variants(src):
    native = 'process' in src['requires']
    for target in TARGETS if native else (None,):
        expected = dict(src)
        if native:
            expected.update(platforms=[target], files=[*src['files'], 'native/helper'])
        name = src['id'] + ('-' + target if native else '') + '.echomod'
        yield name, expected, target


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def download(release, folder):
    for asset in release['assets']:
        name = asset['name']
        check(re.fullmatch(r'[a-z0-9.-]+\.echomod|SHA256SUMS', name), 'Unexpected asset')
        path = folder / name
        with path.open('xb') as out:
            subprocess.run(['gh', 'api', '-H', 'Accept: application/octet-stream',
                            asset['url']], stdout=out, check=True)
        check(asset['digest'] == 'sha256:' + digest(path), 'Digest mismatch: ' + name)


def assemble(folder, repo, tag, sha):
    result, packages, notes = [], [], []
    for src, directory, old in sources():
        if not directory:
            result.append(src)
            continue
        if old and old['build'] == src['build']:
            result.append(old)
            continue
        links = {}
        for name, expected, target in variants(src):
            path = folder / name
            inspect(path, expected, target)
            links[target] = {'artifact': f'https://github.com/{repo}/releases/download/{tag}/{name}',
                             'sha256': digest(path)}
            packages.append(path)
        listing = dict(src)
        if None in links:
            listing['distribution'] = links[None]
        else:
            listing.update(platforms=list(TARGETS), distribution={'targets': links})
        if src.get('icon'):
            listing['icon'] = f'https://raw.githubusercontent.com/{repo}/{sha}/{directory.as_posix()}/{src["icon"]}'
        result.append(listing)
        notes.append(f"- {src['name']} {src['version']} (build {src['build']})")
    check(set(folder.iterdir()) == set(packages) and packages, 'Unexpected or missing packages')
    return {'schemaVersion': 2, 'plugins': result}, packages, notes


def publish(repo, draft, sha):
    check(os.environ['GITHUB_REF'] == 'refs/heads/main', 'Publish from main only')
    check(run('git', 'ls-remote', 'origin', 'refs/heads/main').split()[0] == sha,
          'Main changed during build. Publish the newer revision.')
    endpoint = f'repos/{repo}/releases/{draft}'
    release = json.loads(run('gh', 'api', endpoint))
    tag = release['tag_name']
    check(release['draft'] and release['target_commitish'] == sha, 'Wrong release draft')
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        download(release, folder)
        index, paths, notes = assemble(folder, repo, tag, sha)
        sums = folder / 'SHA256SUMS'
        sums.write_text(''.join(f'{digest(p)}  {p.name}\n' for p in paths), encoding='utf8')
        run('gh', 'release', 'upload', tag, sums)
        result = json.loads(run('gh', 'api', '-X', 'PATCH', endpoint, '-F', 'draft=false',
                                '-f', 'body=Source: ' + sha + '\n\n' + '\n'.join(notes)))
        check(not result['draft'], 'Not published')
        verified = folder / 'verified'
        verified.mkdir()
        download(json.loads(run('gh', 'api', endpoint)), verified)
        for p in [*paths, sums]:
            check(digest(verified / p.name) == digest(p), 'Release mismatch: ' + p.name)
    INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    run('git', 'config', 'user.name', 'github-actions[bot]')
    run('git', 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    run('git', 'add', '--', INDEX)
    run('git', 'commit', '-m', '更新已通过下载校验的官方插件源 ' + tag, '--', INDEX)
    run('git', 'push', 'origin', 'HEAD:refs/heads/main')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['plan', 'inspect', 'publish'])
    parser.add_argument('package', type=Path, nargs='?')
    args = parser.parse_args()
    env = os.environ
    if args.action == 'plan':
        changed = [src['id'] for src, directory, old in sources()
                   if directory and (not old or old['build'] < src['build'])]
        print('New builds:', changed)
        publish_new = bool(changed) and env.get('REQUEST_RELEASE') == 'true'
        with open(env['GITHUB_OUTPUT'], 'a', encoding='utf8') as outputs:
            print('publish=' + str(publish_new).lower(), file=outputs)
    elif args.action == 'inspect':
        matches = [(expected, target) for src, directory, _ in sources() if directory
                   for name, expected, target in variants(src) if name == args.package.name]
        check(len(matches) == 1, 'Unknown package')
        inspect(args.package, *matches[0])
    else:
        publish(env['GITHUB_REPOSITORY'], env['DRAFT_ID'], env['GITHUB_SHA'])
