# Main Menu font calibration record

This page records the earlier Options-row comparison on candidate `c013977cde3684f56de3572877d0afbc745d08890794e6880a5a68f460d22d72`. The face decisions below describe the inputs available for that comparison. The current checkout includes nine Pricedown faces, Bowlby One Regular and Kaushan Script Regular. Studio discovers those files from the bundled directory, identifies each face by content hash and reports target availability through its catalogue. [Bundled fonts](../resources/fonts) · [Font catalogue](../src/studio/main/font-library.cjs)

On 26 November 2026, all nine bundled Pricedown TTFs matched their corresponding entries in the supplied `Pricedown-Complete-Family 2.zip` byte-for-byte. The archive's SHA-256 was `7f945ad4cf23fdab8dc111f06f580dfdcaeb59a60779c13ca7729aa079b07400`. Its comparison report describes conversions from commercial faces. Each TTF records OpenType `OS/2.fsType` value 4 (Preview & Print). The supplied archive establishes the provenance of the files. Application and web redistribution authorization remains undocumented in the project. A fresh Studio checkout loads the bundled TTFs directly.

The installed English GXT supplies Options through key `FEP_OPT`. The original texture dictionary is a protected comparison input. Its SHA-256 is `789de34eb6982e7f38e452dbf7758f2bf88aa3d0799719ec7ad13090e19469a4`. The English GXT SHA-256 is `5a779f819502afa6b5d1d820bda212518df8e930194912a8e93012a08ae3e41b`. The selected installation contains no scalable font file.

| Face | Source and decision |
|---|---|
| Pricedown | The foundry lists nine styles and directs embedding customers to its distributors. No purchased or otherwise authorized application and browser binary was supplied. Live menu role and contour match remain unverified. [Typodermic](https://typodermicfonts.com/pricedown/) |
| Rage Italic | Microsoft identifies Ron Zwingelberg M.W. as the designer and lists separate redistribution licensing information. The logo in this installation is a texture. A script face for the logo would not identify the clickable Options lettering. [Microsoft Typography](https://learn.microsoft.com/en-us/typography/font-list/rage-italic) |
| SF Arborcrest | ShyFoundry describes distinct website and application licences. No exact face/version, authorization to redistribute a particular binary, or per-role match was verified. [ShyFoundry licensing help](https://shyfoundry.com/help) |
| Bowlby One Regular | Development face from Vernon Adams, weight 400. The checked-in binary, OFL and distributor metadata are under `resources/fonts/bowlby-one`. Source commit `8e8163e23a6573833332ef4f10b2c48d78be2c7b`. Google Fonts snapshot `622e423dfc26f899eb30e52c3f20a092b138b739`. Binary SHA-256 `c46a806d7b51fd4987e5f0be449fe40a944cb407e43290ce1cdeed029a8cdc1d`. [Upstream source](https://github.com/googlefonts/bowlbyone/tree/8e8163e23a6573833332ef4f10b2c48d78be2c7b) · [Distributor files and licence](https://github.com/google/fonts/tree/622e423dfc26f899eb30e52c3f20a092b138b739/ofl/bowlbyone) |

The reference under `out/test-runs/source-reference` on the measurement machine was captured inside the embedded diagnostic engine before replacing the original Options glyph path. Its metadata binds the exact loader, WASM, game state and capture. Retail provenance and equivalent reference frames for headings, HUD, subtitles, credits and other contexts were outstanding at the time.

`node tools/menu_text_reference.mjs` measures pink foreground ink in the Options row at full fade, expressed in 1280 × 720 game pixels. It needs the original local captures. Before calibration the source bounds measured 111.43 × 20.89 pixels and the development face measured 154.60 × 33.43. The source top was 325.18 and the development face top was 330.75. These measurements informed the C++ ordinary-row preset. That run wrote `docs/local-state/options-font-comparison.json`. Bounding-box agreement covered placement and extent. Individual letter contours and equivalence across the specification's reference sizes remained open.

## Ordinary Main Menu rows

The original menu renderer selects Standard for save slots 1–8 and Heading for ordinary rows. Start Game, Options and Quit Game all have `SAVESLOT_NONE`. Their source style is Heading and the specified bundled face is Pricedown Black, weight 900. The face file has SHA-256 `3cc9dcb29312c5e6f420e2cef6972e05ae86e70dbb804b926c073b66cd02c124`. [Original row selection](https://github.com/origami-ltd/wasm-revc/blob/acde392e0ba582156fcf516dbaeb73b73adebb3e/src/core/Frontend.cpp#L1077-L1087) · [Style and face requirements](../Prompt.md#source-linked-control-and-property-catalogue)

On 26 November 2026, stopped Studio candidate `b9cc667a2035407f9e5bfb08959165452a64e5722f037d2760d33c7dc14d68df` showed Pricedown Semi Bold on all three stock rows at revision 0. The isolated 800 × 600 Design PNG had SHA-256 `eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6`. Through ordinary Properties, the fixture assigned Pricedown Black to each row in turn. Those were the only three changes in the journal. At revision 3 the PNG had SHA-256 `3780864da8f3c1df8fec4598bf10a2a0995159a827a38a9c4f1b3a9425ad382f`. This supplies a reference for correcting the default in stopped Design. Original-game fidelity and embedded comparisons require their own observations. [Studio journal and frame hashes](../out/test-runs/editor-only/private-role-0658a42bd11a4fd8b72351b2789db481/font-role.json)

| Caption | Changed pixels in its assignment | Pink foreground pixels after assignment | Horizontal centre on the source grid |
| --- | ---: | ---: | ---: |
| Start Game | 981 | 708 | 320 |
| Options | 757 | 491 | 320.4 |
| Quit Game | 955 | 613 | 320 |

Every changed pixel fell within the corresponding glyph or shadow mask in a separate FreeType/HarfBuzz Design WASM measurement. The run took 29.149 seconds, recorded zero gameplay starts and preserved the player fingerprint. [Mask measurement](../out/reports/font-role-engine-ayue4tjz/comparison.json) · [Desktop and build record](../out/test-runs/editor-only/private-role-0658a42bd11a4fd8b72351b2789db481/guard.json)
