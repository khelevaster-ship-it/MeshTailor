"""The files the tools share. test/suite_pins.txt in MeshTailor is the one master list: every shared file, its home repo and
its SHA-256. Each other tool's test/shared_pins.txt is the lines of it that the tool uses.
A shared file is changed only in its home repo; then, in the same piece of work, this is run in MeshTailor first and in every
other tool after it:   python3 -I tools/sync_shared.py <folder holding the tools' clones side by side>
It copies each file from its home and writes the pins again. To share one more file, add a line "-  file  home" to the
master list, and to shared_pins.txt of each tool that uses it. This script is itself on the list."""
import hashlib, os, shutil, sys
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
side = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(here)
repos = {d.lower(): os.path.join(side, d) for d in os.listdir(side) if os.path.isdir(os.path.join(side, d))}
def rows(p): return [l.split() for l in open(p) if l.strip() and not l.startswith("#")]
def sha(p): return hashlib.sha256(open(p, "rb").read()).hexdigest()
is_home = os.path.exists(os.path.join(here, "test", "suite_pins.txt"))
if not is_home and "meshtailor" not in repos: sys.exit("MeshTailor is not in " + side + ": the master list is there.")
master = os.path.join(here if is_home else repos["meshtailor"], "test", "suite_pins.txt")
homes = {f: home for _, f, home in rows(master)}
mine = master if is_home else os.path.join(here, "test", "shared_pins.txt")
out = []
for _, f, *_ in rows(mine):
    if f not in homes: sys.exit(f + " is not on the master list (" + master + ").")
    home = homes[f]; src = os.path.join(repos.get(home.lower(), ""), f); dst = os.path.join(here, f)
    if os.path.exists(src) and os.path.abspath(src) != dst:
        if not is_home or os.path.exists(dst): shutil.copyfile(src, dst)
    elif not os.path.exists(src): print("its home is not here, kept as it is:", f, "(" + home + ")")
    out.append("%s  %s  %s" % (sha(src if os.path.exists(src) else dst), f, home))
head = "# sha256  file  home repo: the master list of the files the tools share (tools/sync_shared.py writes this)\n" if is_home else "# sha256  file  home repo: this tool's lines of MeshTailor's test/suite_pins.txt (tools/sync_shared.py writes this)\n"
open(mine, "w").write(head + "\n".join(out) + "\n")
print(len(out), "shared files pinned")
