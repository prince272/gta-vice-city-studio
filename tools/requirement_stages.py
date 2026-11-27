"""Reviewed host boundaries. Unknown Gate A requirements still need an editor mapping."""

import hashlib


# Keep original public IDs, including rows originally discovered under A.
EXPORT_ONLY = {
    "A/case/FONT-08", "A/case/MENU-09", "A/case/LOAD-UX-12",
    "A/section/a-export-interaction-and-exact-states",
    "A/section/b-one-shared-snapshot-to-archive-algorithm",
    "A/section/c-web-zip-required-built-frontend-engine-assets-and-http-host",
    "A/regression/export-with-user-owned-assets-vs-byo",
    "A/regression/cancel-fail-export-change-icon-replace-asset",
    "A/regression/open-full-export-with-source-game-unavailable",
}

# These entire assertions require a running game or a live accepted revision.
# Mixed cases such as HOST-05 and HOST-08 retain stopped Design obligations.
LIVE_ONLY = {
    "A/case/ENG-02", "A/case/ENG-03", "A/case/ENG-04", "A/case/ENG-05",
    "A/case/HOST-01", "A/case/HOST-02", "A/case/HOST-03", "A/case/HOST-04", "A/case/HOST-06",
    "A/case/MENU-04", "A/case/ENG-06",
    "A/section/early-adapted-revc-debugging-logging-and-game-controls-mandatory-engine-understanding-instrumentation",
    "A/case/GXT-04", "A/case/CAPTION-09", "A/case/CONN-08", "A/case/CLEAN-01",
    "A/regression/receive-a-delayed-apply-response-after-restart",
    "A/regression/run-stop-restart-the-hosted-game-repeatedly",
    "A/section/validate-actual-electron-revc-webassembly-hosting-for-gate-a",
    "A/section/phase-11-host-the-actual-game-inside-studio",
    "A/section/embedded-electron-play-game-real-revc-game-view-placement-and-snapshot-acceptance",
}


SHELL_ONLY = {
    "A/case/GXT-01", "A/case/CONN-01", "A/case/CONN-02", "A/case/CONN-03", "A/case/CONN-07",
    *(f"A/case/CAPTION-{n:02}" for n in range(1, 9)),
    *(f"A/case/MENU-UX-{n:02}" for n in range(1, 8)),
}
DESIGN_ONLY = {"A/case/GXT-02", "A/case/GXT-03"}


def source_digest(row, lines):
    parts = []
    for number in row["source"]:
        start = number - 1
        line = lines[start]
        parts.append(line)
        if line.startswith("#"):
            depth = len(line) - len(line.lstrip("#"))
            for child in lines[number:]:
                if child.startswith("#") and len(child) - len(child.lstrip("#")) <= depth:
                    break
                parts.append(child)
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()


REVIEWED_SOURCES = {
    "A/case/CAPTION-01": "d6ba18211107cc7ee8e48f33369ca02fa2ef169e7efe0b36a34237edbb1b1c22",
    "A/case/CAPTION-02": "60d67c4ca823f7459ce3c0f1f0246a66757376f2d99f2fbcc1ce3089631cc5fc",
    "A/case/CAPTION-03": "bb680038eb71cb1f222a76cf00445cf9887831bafd078081aae96fa3de0d286a",
    "A/case/CAPTION-04": "0cfb027b07677bc2c2fafe1cf37830e39ef68a39caeca0bd075a2858577dbcad",
    "A/case/CAPTION-05": "8ec605a15becec29f153b1053b5a33b9afc7c367982ad0c97445b7b714723c12",
    "A/case/CAPTION-06": "b4bedba8d16b3e23928d138b8a11aad899606a5c46c6e20cedc32368e3058625",
    "A/case/CAPTION-07": "020cf5315cb4b579836d420fe8688df6468c14e0138e677d109e332903e6927a",
    "A/case/CAPTION-08": "330d34a16c548e3a054eb66744cae1a7bd59942639fd1184cc1f074077ac6617",
    "A/case/CAPTION-09": "4c3f8ef192b973be11ce39232dd55c45738515798ad6f7e2ad718929249072dc",
    "A/case/CLEAN-01": "5b595b46ed18159182914782700ab0787713fb9ca79504dd0835a6b4dd1187b4",
    "A/case/CONN-01": "bb9c99541b76e986585a2761cb4a47151c7a0f02f4731d17ec989845a0d41739",
    "A/case/CONN-02": "2354352edb7d40c2841243630ee218fbacce262e342b810181f1a2e1e0d74c5a",
    "A/case/CONN-03": "c427182fbdadbe0d71756f65de827cb4435f857c99d0354ed326504056808fa4",
    "A/case/CONN-07": "b9157efaad9816c8be6a736c69d9f895cd930b2ecd96c24e03957401367cef41",
    "A/case/CONN-08": "3df55e3573732d278c51157ac0d86a09f37fe0c3f87da5587391023341859bb7",
    "A/case/ENG-02": "df0270963bc4ad66483cb2942f7c552bf34482f094af5c44ba968f04f3b5db68",
    "A/case/ENG-03": "4a3b871a07353b177c4dd9133e572b744e8d123bae640e8683459384f4180d90",
    "A/case/ENG-04": "a81593b492ad1bb8c5bd4472c474c8fa2a4185c3b607688d010856ecbaa127d0",
    "A/case/ENG-05": "e3dac14452b723e7d1f264ec96e8b14b5e958a3b1cfb9e36747668fbb6d4e550",
    "A/case/ENG-06": "bf8d6a21a9d4fc81acd86d62252252bf1d251847c986460fb7844665b2448a1c",
    "A/case/FONT-08": "24ea464f2bcaeabd1e9dca069efdb26c17951394ef69c42800747d4410d3c3ba",
    "A/case/GXT-01": "6016bd106ff3d6376decf9b0a98db335dce009ae246413241c3a7b29820b8a40",
    "A/case/GXT-02": "ad6655ad066bef6f0b76bdf0c1fed0aef794b6afd48f19c4cfdcb8bc4ddcc3e3",
    "A/case/GXT-03": "d194da02f05f840cc8a88b1b3e81c200130ad58a335810afb572d6a205d289a9",
    "A/case/GXT-04": "3e63889dc54c3f76a266bb9c8c9a7fb8ce84b9c651dddfd808d4a744b259d3aa",
    "A/case/HOST-01": "5fa6b94110eec4e1b52dffb7b6b08710133e0fb1dbb22c202e7f8209d33b085c",
    "A/case/HOST-02": "7f3edf18c560b0f29c5433ddb652cbd30a8f7b592f899215985693f390d90fd5",
    "A/case/HOST-03": "f43f493a3aa5ab339ea18de906c0efdd0ec5739e97ff96b6435295b6f66be045",
    "A/case/HOST-04": "6131b0a4832da58110195fcd19b42674d9813af0f3c13bfc41f7e1aedd7ef361",
    "A/case/HOST-06": "32add2f0b5b3232fb769804f48ba421eea9050f94575138bd27db2564d9aaf94",
    "A/case/LOAD-UX-12": "71141d8613c7e1d97cab5b4f7b359fc15d1a3585e21bc497c2d28bfa74cec311",
    "A/case/MENU-04": "778bd5292336d9c38258a7e8172e5dffa09019f8eedd01bae8897ffa29652322",
    "A/case/MENU-09": "1efeb388e34621c1db452a0cc7b614eda2949ef60bab282e5b0e4da56d3c8b19",
    "A/case/MENU-UX-01": "47241d12e9594031e1da6fe2ed88da1650e4d0822d942a89b81124a22780ba31",
    "A/case/MENU-UX-02": "2a568a494ac5d86af2b6c6e29b82ba8a54cf8581dd22890e4ce37aab8a3ca188",
    "A/case/MENU-UX-03": "15275566ade9af421cc8955b96cfda9dc69aa7c7b1600d1b7b9f3c3db57a22c0",
    "A/case/MENU-UX-04": "7513e9faa54b729254a61e833c8683ad78231d1438fb50cbf7cbe6c004dae1b7",
    "A/case/MENU-UX-05": "3cb0718c44f07f6cfa2171e537b25d4a91d944013e0dc88e42441a93f992ed1a",
    "A/case/MENU-UX-06": "43794f72591fee24833313caa8d4ca2e96650290c184948369d10b1dfee2ae61",
    "A/case/MENU-UX-07": "23c2846f8aa5bde91d7bd0efe469de874a6429f5febd4b44a5c627ee82d04d5b",
    "A/regression/cancel-fail-export-change-icon-replace-asset": "6fca3f8777ab75ee25c38829b6ad4088d205cc10a001f5a935ac0f6c6c7d31c3",
    "A/regression/export-with-user-owned-assets-vs-byo": "ebd2559a2448c2bb85b4e7ab220ccf8dd0e787b227ea9e6033a13fa8c4dd52af",
    "A/regression/open-full-export-with-source-game-unavailable": "b4240bd88910526583bf72cb562258ce72c7c2a4382ef7b25a2747e4f09d516f",
    "A/regression/receive-a-delayed-apply-response-after-restart": "d7d4b3212f25bc004d9b1bf9a250099f34d1ce279a84856c8989ee5617ead5f5",
    "A/regression/run-stop-restart-the-hosted-game-repeatedly": "029d5f29043c40b0c4dd8982a5e3219b709c4fc54503b4c5dc724967992de63f",
    "A/section/a-export-interaction-and-exact-states": "4ed3af01bae5b69c1819ceba6263e16741c17f69a3030f7077c227e1fe790ac7",
    "A/section/b-one-shared-snapshot-to-archive-algorithm": "8ed8db5f1135412264013b5628eb60d08cfa6b3c62a5a414393bc9dd289aae61",
    "A/section/c-web-zip-required-built-frontend-engine-assets-and-http-host": "2a7830ecda77e1ddf9bd0284e1f9127dcec352b466720704b88bf5f13afb2795",
    "A/section/early-adapted-revc-debugging-logging-and-game-controls-mandatory-engine-understanding-instrumentation": "1b31a85b570e9489305456aba32feb0504dcfc869e615f63c2dd4403cf7abdd1",
    "A/section/embedded-electron-play-game-real-revc-game-view-placement-and-snapshot-acceptance": "66c499bce51d58eca917f27b066eeb857b5ac1260c614dbd9c852ba554a071e3",
    "A/section/phase-11-host-the-actual-game-inside-studio": "5d747bb1bc82b6179762db4f4df2593bde45b096b7a84288c526e1d707f7c128",
    "A/section/validate-actual-electron-revc-webassembly-hosting-for-gate-a": "3f4db91e9840f45d142fffafa1baaf469f1c5d8797162cf10b86f018706b0266"
}


def targets(key, row, lines=None):
    if "targets" in row:
        return tuple(row["targets"])
    if lines is not None and key in REVIEWED_SOURCES and source_digest(row, lines) != REVIEWED_SOURCES[key]:
        row["stageReviewRequired"] = True
        return ("editor", "design", "embeddedGame", "parity", "webZip")
    if row["gate"] == "B" or key in EXPORT_ONLY:
        return ("webZip",)
    if key in LIVE_ONLY:
        return ("embeddedGame", "parity") if key == "A/case/GXT-04" else ("embeddedGame",)
    if key in DESIGN_ONLY:
        return ("editor", "design")
    if key in SHELL_ONLY:
        return ("editor",)
    # Until reviewed these are potential obligations, never automatic passes.
    return ("editor", "design", "embeddedGame", "parity")
