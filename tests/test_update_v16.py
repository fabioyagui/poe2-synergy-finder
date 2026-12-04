import tempfile
from pathlib import Path
from unittest import TestCase,mock
import atualizar_instalacao as updater

class UpdaterTests(TestCase):
    def fixture(self,p,ver):
        (p/'src').mkdir(parents=True);(p/'src/__init__.py').write_text(f"VERSION = '{ver}'\n")
        (p/'app.py').write_text('old' if ver=='0.15.0' else 'new')
        (p/'data/pob').mkdir(parents=True);(p/'data/pob/current.xml').write_text('MY BUILD')
        (p/'engine').mkdir();(p/'engine/do-not-change').write_text('MY ENGINE')
    def test_upgrade_preserves_data_engine_and_backups(self):
        with tempfile.TemporaryDirectory() as tmp:
            s=Path(tmp)/'src';t=Path(tmp)/'old';self.fixture(s,updater.PACKAGE_VERSION);self.fixture(t,'0.15.0')
            backup=updater.update(s,t)
            self.assertEqual(updater.version(t),updater.PACKAGE_VERSION)
            self.assertEqual((t/'data/pob/current.xml').read_text(),'MY BUILD')
            self.assertEqual((t/'engine/do-not-change').read_text(),'MY ENGINE')
            self.assertEqual((backup/'app.py').read_text(),'old')
    def test_rollback_program_files_on_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            s=Path(tmp)/'src';t=Path(tmp)/'old';self.fixture(s,updater.PACKAGE_VERSION);self.fixture(t,'0.15.0')
            original=updater.atomic_copy
            def copy(src,dst):
                if src==s/'src/__init__.py':raise OSError('test failure')
                return original(src,dst)
            with mock.patch.object(updater,'atomic_copy',copy),self.assertRaises(OSError):updater.update(s,t)
            self.assertEqual((t/'app.py').read_text(),'old');self.assertEqual(updater.version(t),'0.15.0')
    def test_self_target_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            s=Path(tmp);self.fixture(s,updater.PACKAGE_VERSION)
            with self.assertRaises(ValueError):updater.update(s,s)
    def test_overlay_ships_without_node_modules_or_local_images(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp);self.fixture(p,updater.PACKAGE_VERSION)
            (p/'overlay/renderer/data').mkdir(parents=True);(p/'overlay/renderer/data/mappins.js').write_text('pins')
            (p/'overlay/node_modules/electron').mkdir(parents=True);(p/'overlay/node_modules/electron/index.js').write_text('dep')
            (p/'overlay/renderer/worldmap').mkdir();(p/'overlay/renderer/worldmap/act1.jpg').write_bytes(b'img')
            (p/'overlay/tools/mappins/pins').mkdir(parents=True);(p/'overlay/tools/mappins/pins/act1.json').write_text('{}')
            (p/'overlay/tools/mappins/pins/wiki-act1.jpg').write_bytes(b'img')
            got={x.as_posix() for x in updater.files(p)}
            self.assertIn('overlay/renderer/data/mappins.js',got);self.assertIn('overlay/tools/mappins/pins/act1.json',got)
            for local in ('overlay/node_modules/electron/index.js','overlay/renderer/worldmap/act1.jpg','overlay/tools/mappins/pins/wiki-act1.jpg'):
                self.assertNotIn(local,got)
    def test_managed_files_exclude_userdata(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp);self.fixture(p,'0.16.0')
            self.assertFalse(any(x.parts[0] in {'engine','data'} for x in updater.files(p)))
