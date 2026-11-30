"""Write one image request per shop part (assets/requests/parts/<id>.json). Existing files are kept."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "requests" / "parts"

MOTOR = "a small DC motor for a toy-scale racing car (about 3 cm long): cylindrical can with two flat sides, black plastic end bell with vents, two copper terminals"
SINGLE = "one short steel output shaft with a tiny 8-tooth pinion gear"
DOUBLE = "output shafts sticking out of BOTH ends of the can (double-shaft motor), a tiny pinion gear on each end"
GEARSET = "a set of tiny plastic spur and crown gears for a toy-scale racing car laid out neatly (3 to 4 gears, each 1 to 2 cm), with a small pinion"
TIRE = "a pair of toy-scale racing car wheels with tyres"
ROLLER = "a pair of small guide rollers for a toy-scale racing car (they roll along the track wall), with mounting screws"

SUBJECTS = {
    "motor-standard": f"{MOTOR}, plain silver steel can, {SINGLE}.",
    "motor-atomic": f"{MOTOR}, satin champagne-gold can, {SINGLE}.",
    "motor-torque": f"{MOTOR}, deep green anodized can, chunky look, {SINGLE}.",
    "motor-rev": f"{MOTOR}, light sky-blue anodized can with fine machining, {SINGLE}.",
    "motor-light": f"{MOTOR}, pearl white can with a thin cyan ring, {SINGLE}.",
    "motor-speed": f"{MOTOR}, orange anodized can with slots, {SINGLE}.",
    "motor-power": f"{MOTOR}, gunmetal black can with yellow accent ring and extra cooling slots, {SINGLE}.",
    "motor-sprint": f"{MOTOR}, chrome purple can with heat-sink fins, {SINGLE}.",
    "motor-standard-pro": f"{MOTOR}, plain silver can, {DOUBLE}.",
    "motor-atomic-pro": f"{MOTOR}, satin champagne-gold can, {DOUBLE}.",
    "motor-torque-pro": f"{MOTOR}, deep green can, {DOUBLE}.",
    "motor-rev-pro": f"{MOTOR}, light sky-blue can, {DOUBLE}.",
    "motor-light-pro": f"{MOTOR}, pearl white can with cyan ring, {DOUBLE}.",
    "motor-hyper-pro": f"{MOTOR}, metallic red can, {DOUBLE}.",
    "motor-mach-pro": f"{MOTOR}, glossy black can with electric blue stripes, {DOUBLE}.",
    "gear-4.0": f"{GEARSET}, yellow plastic.",
    "gear-4.2": f"{GEARSET}, light green plastic.",
    "gear-5.0": f"{GEARSET}, larger crown gear, grey plastic.",
    "gear-3.7": f"{GEARSET}, blue plastic.",
    "gear-3.5": f"{GEARSET}, bright red plastic.",
    "gear-3.7-precision": f"{GEARSET}, black precision-machined plastic with very fine teeth and a metal pinion.",
    "gear-4.0-pro": "a set of tiny plastic gears for a double-shaft toy racing car: two pinions and two counter gears plus two spur gears, yellow plastic.",
    "gear-3.7-pro": "a set of tiny plastic gears for a double-shaft toy racing car: two pinions, two counter gears, two spur gears, blue plastic.",
    "gear-3.5-pro": "a set of tiny plastic gears for a double-shaft toy racing car: two pinions, two counter gears, two spur gears, red plastic.",
    "gear-3.5-pro-precision": "a set of tiny precision gears for a double-shaft toy racing car, black plastic with fine teeth and brass pinions.",
    "tire-low": f"{TIRE}: small 24 mm low-profile black rubber tyres on six-spoke grey wheels.",
    "tire-low-hard": f"{TIRE}: small 24 mm hard compound grey tyres with smooth surface on black wheels.",
    "tire-standard": f"{TIRE}: 26 mm black rubber tyres with shallow tread on white five-spoke wheels.",
    "tire-hard": f"{TIRE}: 26 mm hard compound light grey tyres with smooth slick surface on black wheels.",
    "tire-sponge": f"{TIRE}: 26 mm soft sponge tyres (porous foam texture, dark grey) on blue wheels.",
    "tire-large": f"{TIRE}: 28 mm large-diameter black rubber tyres with tread on silver wheels.",
    "tire-large-hard": f"{TIRE}: 28 mm large-diameter hard slick tyres, smoky grey, on gold wheels.",
    "tire-xl": f"{TIRE}: extra-large 31 mm diameter tall black tyres with deep tread on carbon-look wheels.",
    "roller-plastic": f"{ROLLER}: plain 9 mm white plastic rollers.",
    "roller-bearing": f"{ROLLER}: 13 mm rollers with visible ball bearings, black plastic rims.",
    "roller-alu-ring": f"{ROLLER}: 13 mm machined aluminium rollers with a thin red plastic ring around the edge.",
    "roller-2stage": f"{ROLLER}: stacked two-stage aluminium rollers (two diameters on one axle), blue anodized.",
    "roller-plastic-19": f"{ROLLER}: large 19 mm white plastic rollers.",
    "roller-wide": f"{ROLLER}: large 19 mm machined aluminium rollers, polished silver.",
    "roller-low-friction": f"{ROLLER}: large 19 mm titanium-colour rollers with ceramic ball bearings, premium machining.",
    "brake-soft": "a small strip of soft brake sponge (light blue foam) for a toy racing car, with double-sided tape backing, plus a small plastic brake stay.",
    "brake-mid": "a small strip of medium brake sponge (red foam) for a toy racing car, on a black plastic brake stay.",
    "brake-hard": "a small strip of hard brake sponge (black rubber-like foam) for a toy racing car, on a reinforced plastic brake stay.",
    "brake-carbon-stay": "a small carbon-fibre brake stay plate for a toy racing car with a thin grey brake sponge attached.",
    "damper-light": "a pair of small cylindrical brass mass dampers (weights) for a toy racing car with mounting screws and collars.",
    "damper-heavy": "a set of large heavy cylindrical steel mass dampers for a toy racing car with screws.",
    "damper-ball-link": "a ball-link mass damper unit for a toy racing car: a carbon arm with a ball joint and a brass weight.",
    "bearing-metal": "four tiny bronze sintered metal bushings for a toy racing car axle, arranged neatly.",
    "bearing-620": "four tiny steel ball bearings (6 mm diameter, visible balls) for a toy racing car, arranged neatly.",
    "bearing-850": "four tiny steel ball bearings (8 mm diameter) with rubber seals, arranged neatly.",
    "bearing-hollow-set": "two hollow stainless steel axle shafts (2 mm) and four small ball bearings for a toy racing car, laid out neatly.",
    "plate-frp": "a thin glass-fibre (FRP) reinforcement plate for a toy racing car bumper, translucent light grey with many mounting holes.",
    "plate-frp-wide": "a wide thin glass-fibre (FRP) reinforcement plate for a toy racing car with roller mounting holes at both far ends.",
    "plate-carbon": "a thin carbon-fibre reinforcement plate for a toy racing car bumper, visible carbon weave, many mounting holes.",
    "battery-nimh-2aa": "two rechargeable AA-size NiMH battery cells, plain dark blue wrap with no text.",
    "battery-nimh-light": "two slim lightweight rechargeable AA cells, white wrap with a thin green band, no text.",
    "battery-nimh-2500": "two high-capacity rechargeable AA cells, black wrap with silver band, no text.",
    "battery-nimh-power": "two high-power rechargeable AA cells, red and black wrap with a lightning-bolt shape (no text).",
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    made = 0
    for pid, subject in SUBJECTS.items():
        f = OUT / f"{pid}.json"
        if f.exists():
            continue
        req = {
            "id": f"part-{pid}",
            "category": "part-icon",
            "purpose": f"shop image for part {pid}",
            "style": "part-icon",
            "prompt": f"Subject: {subject}",
            "final": {"path": f"public/images/parts/{pid}.webp", "size": 512, "format": "webp"},
        }
        f.write_text(json.dumps(req, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        made += 1
    print(f"{made} new requests, {len(SUBJECTS)} total")


if __name__ == "__main__":
    main()
