"""Linux launcher. Fail closed if syscall filtering is unavailable."""
import ctypes as c
import errno
import os
import shutil
import socket
import sys

sec = c.CDLL("libseccomp.so.2")
sec.seccomp_init.restype = c.c_void_p
ctx = c.c_void_p(sec.seccomp_init(c.c_uint32(0x7fff0000)))
if not ctx:
    raise RuntimeError("no filter")
for name in ("socket", "socketpair", "connect", "bind", "accept", "accept4",
             "sendto", "sendmsg", "sendmmsg", "io_uring_setup"):
    nr = sec.seccomp_syscall_resolve_name(name.encode())
    if nr >= 0 and sec.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, nr, 0):
        raise RuntimeError(name)
if sec.seccomp_load(ctx):
    raise RuntimeError("no seccomp")
try:
    socket.socket()
except PermissionError:
    pass
else:
    raise RuntimeError("network still available")
node = shutil.which("node")
worker = os.path.abspath("lab/forecast.cjs")
files = [worker, os.path.abspath("index.html")]
if sys.argv[1:] == ["asof"]:
    worker = os.path.abspath("lab/asof-worker.cjs")
    files += [worker, os.path.abspath("market-math.js"), os.path.abspath("lab/asof-math.cjs")]
elif sys.argv[1:] == ["draw"]:
    worker = os.path.abspath("lab/draw-worker.cjs")
    files += [worker, *[os.path.abspath(p) for p in (
        "lab/draw-model.cjs", "lab/asof-worker.cjs", "lab/asof-math.cjs", "market-math.js")]]
elif sys.argv[1:]:
    raise RuntimeError("unknown worker")
os.execve(node, [node, "--permission", *["--allow-fs-read=" + f for f in files], worker],
          {"TZ": "UTC", "LANG": "C", "LAB_OFFLINE": "yes"})
