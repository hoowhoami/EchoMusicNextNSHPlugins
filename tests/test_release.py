import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from scripts import release


class Releases(unittest.TestCase):
    def test_platforms(self):
        for arch, windows, linux, mac in [('arm64', 0xaa64, 183, 12), ('x64', 0x8664, 62, 7)]:
            pe = b'MZ' + bytes(58) + (64).to_bytes(4, 'little') + b'PE\0\0'
            elf = b'\x7fELF\x02\x01' + bytes(12)
            self.assertEqual(release.architecture(pe + windows.to_bytes(2, 'little')), 'windows-' + arch)
            self.assertEqual(release.architecture(elf + linux.to_bytes(2, 'little')), 'linux-' + arch)
            self.assertEqual(release.architecture(b'\xcf\xfa\xed\xfe' + bytes([mac, 0, 0, 1])), 'macos-' + arch)

    def test_reject_unexpected_contents(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'test.echomod'
            row = {'entry': 'entry.js', 'files': []}
            with zipfile.ZipFile(path, 'w') as z:
                z.writestr('manifest.json', json.dumps(row))
                z.writestr('entry.js', 'function onEvent(){}')
            release.inspect(path, row, None)
            with zipfile.ZipFile(path, 'a') as z:
                z.writestr('other', b'surprise')
            with self.assertRaises(ValueError):
                release.inspect(path, row, None)

    def test_stale_checkout_cannot_publish(self):
        with patch.dict('os.environ', GITHUB_REF='refs/heads/main'), patch.object(release, 'run', return_value='new main') as run:
            with self.assertRaises(ValueError):
                release.publish('account/repo', '123', 'old')
            self.assertEqual(run.call_count, 1)
