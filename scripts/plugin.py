"""Pack an open Noxus plugin using Python 3. No account or NSH install is needed."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile


def sha(data):
    return hashlib.sha256(data).hexdigest()


def sign(files, key):
    # OpenSSL is optional. Never copy the author's key into the archive.
    index = ''.join(f'{sha(files[k])}  {k}\n' for k in sorted(files)).encode()
    pub = subprocess.check_output(['openssl', 'pkey', '-in', key, '-pubout', '-outform', 'DER'])
    if len(pub) != 44 or pub[:12] != bytes.fromhex('302a300506032b6570032100'):
        parser.error('Use an Ed25519 private key')
    with tempfile.TemporaryDirectory() as tmp:
        message = Path(tmp, 'index')
        message.write_bytes(index)
        signature = subprocess.check_output(
            ['openssl', 'pkeyutl', '-sign', '-rawin', '-inkey', key, '-in', message])
    return json.dumps({'key': base64.b64encode(pub[-32:]).decode(),
                       'signature': base64.b64encode(signature).decode()}).encode()


def encode(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode()


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('directory', type=Path)
parser.add_argument('--out', type=Path, default=Path('build/plugins'))
parser.add_argument('--sign', type=Path, help='Optional personal Ed25519 PEM key outside the plugin')
parser.add_argument('--url', help='Public HTTPS URL for the .echomod in the published manifest')
args = parser.parse_args()
root = args.directory.resolve()
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
plugin_id, build = manifest['id'], manifest['build']
if len(plugin_id) > 150 or not re.fullmatch(r'[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+', plugin_id):
    parser.error('Use a lowercase reverse domain id, e.g. org.example.reader')
if type(build) is not int or not 0 < build < 2**53:
    parser.error('build must be a positive safe integer')
if (manifest.get('format'), manifest.get('runtime'), manifest.get('api')) != ('echomod', 'noxus-js', '1.0'):
    parser.error('Expected echomod, noxus-js, API 1.0')
if not manifest['name'].strip() or not manifest['version'].strip() or not manifest['entry'].endswith('.js'):
    parser.error('Expected a name, version and JS entry')
if args.url and not args.url.startswith('https://'):
    parser.error('Use an HTTPS artifact URL')
manifest.pop('distribution', None)
files = {'manifest.json': encode(manifest)}
# Package only explicitly listed files, never a recursive copy of a working tree.
for name in [manifest['entry'], *manifest.get('files', [])]:
    if (len(name) > 240 or any(not re.fullmatch(r'[a-zA-Z0-9_-][a-zA-Z0-9._-]*', part)
                               for part in name.split('/')) or name.lower() == 'signature.json'
            or name.lower() in {s.lower() for s in files}):
        parser.error(f'Invalid or duplicate file: {name}')
    path = root / name
    if path.resolve() != path or not path.is_file() or (args.sign and path.samefile(args.sign)):
        parser.error(f'Expected a regular file: {name}')
    files[name] = path.read_bytes()
    if name.endswith('.js') and len(files[name]) > 1024**2:
        parser.error('JS entry exceeds 1 MiB')
files[manifest['entry']].decode('utf-8')
if args.sign:
    files['signature.json'] = sign(files, args.sign)
if len(files) > 256 or len(files['manifest.json']) > 65536 or sum(map(len, files.values())) > 64 << 20:
    parser.error('Too many files, oversized manifest or archive')
out = args.out / plugin_id / str(build)
out.mkdir(parents=True, exist_ok=True)
package = out / (plugin_id + '.echomod')
with tempfile.TemporaryDirectory(dir=out) as tmp:
    temp = Path(tmp, package.name)
    with zipfile.ZipFile(temp, 'w') as archive:
        for name in sorted(files):
            archive.writestr(zipfile.ZipInfo(name), files[name], compress_type=zipfile.ZIP_DEFLATED)
    if temp.stat().st_size > 64 << 20:
        parser.error('Package exceeds 64 MiB')
    temp.replace(package)
digest = sha(package.read_bytes())
manifest['distribution'] = {'artifact': args.url or package.name, 'sha256': digest}
(out / 'manifest.json').write_bytes(encode(manifest))
(out / 'echo-plugins.json').write_bytes(encode({'schemaVersion': 2, 'plugins': [manifest]}))
(out / (package.name + '.sha256')).write_text(f'{digest}  {package.name}\n')
print(f'{digest}  {package}')
