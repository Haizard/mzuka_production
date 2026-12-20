# Camera LUT licenses

The LUT files in this folder are used by the camera-profile renderer. Only the
manifest entries are valid; the renderer never accepts a path from AI output.

## Licensed files

- `sony-slog3-to-rec709.cube` — Sony S-Log3 / S-Gamut3.Cine to Rec.709 Standard.
  Source: [cgardev/cameraluts](https://github.com/cgardev/cameraluts/blob/main/luts/sony/fx_series_a7v/Sony_FX_A7V_SLog3_SGamut3Cine_Standard.cube).
  License: MIT. Full text: `licenses/cgardev-cameraluts-LICENSE.txt`.
- `dji-hlg-to-rec709.cube` — HLG (BT.2100) to Rec.709, BBC LUT 8a
  (HLG to BT.709 Type 1 display down-mapping, CAM).
  Source: [bbc/bbc_hdr_television_production_luts](https://github.com/bbc/bbc_hdr_television_production_luts).
  License: Apache-2.0. Full text: `licenses/BBC-LUT-LICENSE.txt`.
- `panasonic-vlog-to-rec709.cube` — Panasonic V-Log / V-Gamut to Rec.709 (official
  Panasonic conversion, 33-point).
  Source: hosted by [cubelut.com](https://cubelut.com/restore-luts/panasonic-vlog-rec709)
  as the official Panasonic file `VLog_to_V709_forV35_ver100.cube`; original file
  by Panasonic.
  License: cubelut.com redistributes this file under CC BY 4.0. Panasonic's own
  download terms limit the file to personal use; review before shipping to
  third parties.
- `canon-clog3-to-rec709.cube` — Canon C-Log3 / Cinema Gamut to Rec.709 (33-point).
  Source: [FestivalLUTs](https://festivalluts.com/lut/vvb2zvv/canon-c-log3-rec709).
  License: CC BY 4.0 (FestivalLUTs, @leo); free for commercial use.
- `fujifilm-flog2-to-rec709.cube` — Fujifilm F-Log2 / F-Gamut to Rec.709 (65-point).
  Source: [Luttie](https://luttie.app/luts/fujifilm-flog2-to-rec709).
  License: free for commercial work (Luttie).
- `dji-dlog-to-rec709.cube` — DJI D-Log / D-Gamut to Rec.709 (65-point).
  Source: [Luttie](https://luttie.app/luts/dji-dlog-to-rec709).
  License: free for commercial work (Luttie).
- `phone-natural-look.cube` — phone natural contrast look (creative look,
  33-point).
  Source: [DAEDAL Travel & Documentary pack](https://daedal.art/resources/travel-and-documentary-pack/)
  (`DAEDAL_01_Natural_Vivid.cube`).
  License: CC0 1.0. Free for any use, no credit required.

## Project-generated approximations

None. All seven LUT files are now downloaded from public sources; the
approximation generator is retained only for regeneration of the manifest.

Manufacturer LUTs from Sony, Canon, Panasonic, Fujifilm and DJI are free to
download for personal use, but their terms do not always grant redistribution
or embedding rights. The files above that are not MIT/Apache-2.0 come from
community hosts that state a free-for-commercial-use or CC BY 4.0 licence;
review those terms before shipping to third parties.
