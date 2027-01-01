"""Credencial no perfil do Windows e aviso pelo sistema, sem incluir texto em comandos."""
import ctypes
import os
import subprocess


class Blob(ctypes.Structure):
    _fields_ = [("size", ctypes.c_uint32), ("data", ctypes.c_void_p)]


def protect(raw, decrypt=False):
    # DPAPI do usuário atual, sem chave no código ou na pasta publicada.
    source = ctypes.create_string_buffer(raw)
    src = Blob(len(raw), ctypes.addressof(source))
    out = Blob()
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    fn = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    if not fn(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(out)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(out.data, out.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(out.data))


def toast(title, body):
    if os.name != "nt":
        return False
    script = r"""
$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('<toast activationType="protocol" launch="http://127.0.0.1:8790/#radar"><visual><binding template="ToastGeneric"><text/><text/></binding></visual></toast>')
$nodes = $xml.GetElementsByTagName('text')
$nodes.Item(0).InnerText = $env:HIDEOUT_TITLE
$nodes.Item(1).InnerText = $env:HIDEOUT_BODY
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
$sender = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app)
if ($sender.Setting.ToString() -ne 'Enabled') { exit 2 }
$sender.Show([Windows.UI.Notifications.ToastNotification]::new($xml))
"""
    try:
        proc = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                              env=dict(os.environ, HIDEOUT_TITLE=title[:100], HIDEOUT_BODY=body[:190]),
                              creationflags=subprocess.CREATE_NO_WINDOW, timeout=10, capture_output=True)
        return proc.returncode == 0
    except (OSError, ValueError, subprocess.SubprocessError):
        return False
