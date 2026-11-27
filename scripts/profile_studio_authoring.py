"""Profile authoring transactions in disposable journals from the current checkout."""
import argparse
import cProfile
import json
import math
import pstats
import subprocess
import sys
import tempfile
import time
from pathlib import Path

SERVICE = Path.cwd() / "src" / "services" / "authoring.py"
sys.path.insert(0, str(SERVICE.parent))
import authoring


def percentiles(samples):
    ordered = sorted(samples)
    return {name: round(ordered[math.ceil(len(ordered) * fraction) - 1], 2)
            for name, fraction in (("median", .5), ("p95", .95), ("p99", .99))}


def run(profile_target):
    results = []
    for history_size in (1, 51, 301):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            owner = authoring.ROW_IDS[0]
            command = dict(identity="profile-authoring", command="set", element=owner, field=authoring.X)
            authoring.apply(root, dict(command, revision=0, value=301))
            journal = folder / "installation.json"
            state = authoring.open_record(folder, command["identity"])
            event = state["history"][0].copy()
            # Extend a real transaction into a repeatable long history, then validate the full fixture.
            for revision in range(2, history_size + 1):
                value = 300 + revision % 2
                state["history"].append(dict(event, revision=revision,
                    before={authoring.X: 601 - value}, after={authoring.X: value}))
                state["overrides"][owner] = {authoring.X: value}
            state.update(revision=history_size, runtimeRevision=history_size, cursor=history_size)
            authoring.save(journal, state)
            assert authoring.open_record(folder, command["identity"]) == state

            wall, cpu, publication = [], [], []
            writes = []
            for index in range(26):
                request = dict(command, revision=history_size + index, value=300 + index % 2)
                start, start_cpu = time.perf_counter(), time.process_time()
                applied = authoring.apply(root, request, lambda _source: writes.append(time.perf_counter()))
                end, end_cpu = time.perf_counter(), time.process_time()
                assert applied["revision"] == request["revision"] + 1
                if index >= 2:
                    wall.append((end - start) * 1000)
                    cpu.append((end_cpu - start_cpu) * 1000)
                    publication.append((end - writes[-1]) * 1000)
            assert len(writes) == 26

            elapsed = []
            for index in range(12):
                request = dict(command, revision=history_size + 26 + index, value=300 + index % 2)
                start = time.perf_counter()
                process = subprocess.run([sys.executable, str(SERVICE), str(root)],
                    input=json.dumps(request), encoding="utf-8", capture_output=True, check=True)
                elapsed.append((time.perf_counter() - start) * 1000)
                assert json.loads(process.stdout)["revision"] == request["revision"] + 1
            results.append(dict(startingHistory=history_size, inProcessSamples=len(wall), subprocessSamples=len(elapsed),
                inProcessWallMs=percentiles(wall), inProcessCpuMs=percentiles(cpu), subprocessWallMs=percentiles(elapsed),
                publicationThroughProjectionMs=percentiles(publication), payloadBytes=len(process.stdout.encode("utf-8")),
                journalBytes=journal.stat().st_size, observedInProcessPublicationStarts=len(writes)))

            if profile_target and history_size == 301:
                profiler = cProfile.Profile()
                for index in range(8):
                    profiler.runcall(authoring.apply, root,
                        dict(command, revision=history_size + 38 + index, value=300 + index % 2))
                profiler.dump_stats(profile_target)
                with Path(str(profile_target) + ".txt").open("w", encoding="utf-8") as stream:
                    pstats.Stats(profiler, stream=stream).sort_stats("cumulative").print_stats(32)
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profile_target", type=Path, nargs="?")
    run(parser.parse_args().profile_target)
