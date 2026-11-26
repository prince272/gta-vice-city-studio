"""Build one incremental, diagnostic reVC WASM candidate on Windows."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from engine_evidence import patch_identity
from installation import digest
from storage import ROOT, STATE, preflight, save

ENGINE = ROOT / "engine/revc"
SDK = ROOT / "vendors/emsdk"
OUT = ROOT / "out/game-builds/wasm-release"
PIN = "acde392e0ba582156fcf516dbaeb73b73adebb3e"
SDK_PIN = "c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56"


def checkout(path, url, pin):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "--config", "core.autocrlf=false", "--no-checkout", "--filter=blob:none", url, path], check=True)
        subprocess.run(["git", "-C", path, "checkout", "--detach", pin], check=True)
    head = subprocess.check_output(["git", "-C", path, "rev-parse", "HEAD"], text=True).strip()
    if head != pin:
        raise RuntimeError(f"{path.name} HEAD differs from pin. Preserve and reconcile local work.")


def program(name):
    found = shutil.which(name)
    if found:
        return Path(found)
    vs = Path(os.environ["ProgramFiles"]) / "Microsoft Visual Studio"
    return next(vs.glob(f"*/*/Common7/IDE/CommonExtensions/Microsoft/CMake/**/{name}.exe"))


def compiler_environment():
    env = os.environ.copy()
    env.pop("GTA_VC_RE_DIR", None)
    # HarfBuzz's source archive contains deeply nested fixtures on Windows.
    env.setdefault("EM_PORTS", str(ROOT / "out/ports"))
    env.update(EM_CONFIG=str(SDK / ".emscripten"), EMSDK=str(SDK))
    return env


def build():
    preflight()
    # Retain one verified binary pair while compiling the next candidate.
    proof = ROOT / "out/test-runs/embedded-engine/observations.json"
    identity = STATE / "engine-build.json"
    if proof.exists() and identity.exists():
        last = json.loads(proof.read_text())
        prior = json.loads(identity.read_text())
        if last.get("outcome") == "Passed" and last.get("engine") == prior:
            previous = OUT.parent / "last-verified"
            previous.mkdir(exist_ok=True)
            hashes = dict(prior["artifacts"], **{"studio-design.wasm":prior["design"]})
            if prior.get("designLoader"):
                hashes["studio-design.mjs"] = prior["designLoader"]
            for name, checksum in hashes.items():
                source, retained = OUT / "src" / name, previous / name
                if not retained.exists() or digest(retained) != checksum:
                    if not source.is_file() or digest(source) != checksum:
                        raise ValueError(f"Cannot retain changed build product {name}")
                    shutil.copyfile(source, retained)
            save(previous / "engine-build.json",prior)
    checkout(ENGINE, "https://github.com/origami-ltd/wasm-revc.git", PIN)
    checkout(SDK, "https://github.com/emscripten-core/emsdk.git", SDK_PIN)
    checkout(ROOT / "vendors/wasm-com-br", "https://github.com/origami-ltd/wasm.com.br.git",
             "4f050344abea8c2735a9db9269644d1ff2ab130f")
    checkout(ROOT / "vendors/iii-vc-sa-windowed-mode", "https://github.com/ThirteenAG/III.VC.SA.WindowedMode.git",
             "ae226d41efc987f377a2e4371d2a4d1353cff0ee")
    checkout(ENGINE / "vendor/rmlui", "https://github.com/mikke89/RmlUi.git",
             "ba95ffe8bfb6370efb2cdcca927eaad4710c5413")
    subprocess.run(["git", "-C", ENGINE, "submodule", "update", "--init", "--recursive",
                    "--depth=1", "--jobs=4"], check=True)
    patch = ROOT / "tools/patches/studio-diagnostics.patch"
    apply = ["git", "-C", ENGINE, "apply", "--ignore-space-change"]
    if subprocess.run([*apply, "--reverse", "--check", patch], capture_output=True).returncode:
        subprocess.run([*apply, "--check", patch], check=True)
        subprocess.run([*apply, patch], check=True)
    source = patch_identity(ENGINE, patch)
    if not (SDK / "upstream/emscripten/emcc.py").exists():
        subprocess.run([sys.executable, SDK / "emsdk.py", "install", "4.0.23"], check=True)
    subprocess.run([sys.executable, SDK / "emsdk.py", "activate", "4.0.23"], check=True)
    cmake = program("cmake")
    ninja = program("ninja")
    em = SDK / "upstream/emscripten"
    env = compiler_environment()
    env.update(CMAKE_BUILD_PARALLEL_LEVEL=str(min(8, os.cpu_count() or 2)),
               PATH=os.pathsep.join(map(str, [ninja.parent, cmake.parent, em, env["PATH"]])))
    OUT.mkdir(parents=True, exist_ok=True)
    configure = [cmake, "-S", ENGINE, "-B", OUT, "-G", "Ninja",
                 f"-DCMAKE_MAKE_PROGRAM={ninja.as_posix()}",
                 f"-DCMAKE_TOOLCHAIN_FILE={(em / 'cmake/Modules/Platform/Emscripten.cmake').as_posix()}",
                 "-DCMAKE_EXPORT_COMPILE_COMMANDS=ON", "-DCMAKE_POLICY_VERSION_MINIMUM=3.5",
                 "-DCMAKE_BUILD_TYPE=Release", "-DREVC_AUDIO=OAL", "-DREVC_WITH_OPUS=OFF",
                 "-DLIBRW_TOOLS=OFF", "-DLIBRW_INSTALL=OFF", "-DLIBRW_EXAMPLES=OFF",
                 f"-DSTUDIO_FONT_FILE={(ROOT / 'resources/fonts/bowlby-one/BowlbyOne-Regular.ttf').as_posix()}",
                 "-DSTUDIO_DIAGNOSTICS=ON"]
    log = OUT / "build.log"
    with log.open("w", encoding="utf-8") as output:
        for command in (configure, [cmake, "--build", OUT, "--target", "reVC", "studio-design"]):
            result = subprocess.run(command, env=env, stdout=output, stderr=subprocess.STDOUT)
            if result.returncode:
                raise RuntimeError(f"Engine build exited {result.returncode}. Inspect {log}")
    artifacts = {n: digest(OUT / "src" / n) for n in ("reVC.js", "reVC.wasm")}
    if patch_identity(ENGINE, patch) != source:
        raise ValueError("The live reVC checkout changed during the build")
    save(STATE / "engine-build.json", dict(upstream=PIN, sdk=SDK_PIN, **source,
         compileCommands=digest(OUT / "compile_commands.json"),
         design=digest(OUT / "src/studio-design.wasm"), designLoader=digest(OUT / "src/studio-design.mjs"),
         rmlui="ba95ffe8bfb6370efb2cdcca927eaad4710c5413", artifacts=artifacts))
    print(json.dumps(artifacts))


if __name__ == "__main__":
    build()
