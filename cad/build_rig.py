"""
Demorigg för läckagevakten: 3D-utskrivbara delar, genererade med CadQuery.

Kör:  python build_rig.py   (kräver: pip install cadquery)
Ger:  step/*.step  (öppna i Fusion: Arkiv > Öppna)  och  stl/*.stl  (till slicern)

Alla mått i mm. Ändra parametrarna nedan och kör om skriptet.
Mått på kortet och modulerna kommer från Atech-SDK:ns CAD-data (atech sim-assets,
"atech-module-renders v1.5"). Portplaceringen där är en platshållare från Atech:
mät på riktiga hårdvaran innan ni skriver ut allt (se README.md, "Mät först").
"""
import os
import cadquery as cq

# ----------------------------------------------------------------- parametrar
CLR = 0.4            # spel för passningar (öka till 0.5–0.6 om skrivaren skriver "fett")

# Atech 14-portskort och moduler (från Atech CAD)
BOARD_W, BOARD_L, BOARD_T = 60.0, 120.0, 7.0
SEAT_Z = 3.2         # modulernas underkant över kortets underkant
PORT_PITCH = 20.0    # portarnas c/c-avstånd
HOUS_W = 19.5        # DC-motormodulens hus: bredd (tvärs axeln)
HOUS_L = 20.1        #   längd längs axeln (sticker ut ca 19,4 mm utanför kortkanten)
HOUS_H = 19.14       #   höjd
SHAFT_D = 3.0        # motoraxel
SHAFT_FLAT = 2.5     # D-axel: mått över flatan. Sätt = SHAFT_D om axeln är rund.
SHAFT_LEN = 8.8      # axelns längd utanför huset
SHAFT_Z = 10.14      # axelns centrum över modulens underkant
HOUS_OVERHANG = 19.35  # hur långt huset sticker ut utanför kortets kant

# Slang (silikonslang 6x8 rekommenderas: mjuk och lätt att klämma)
TUBE_ID = 6.0
TUBE_OD = 8.0
TUBE_WALL = (TUBE_OD - TUBE_ID) / 2

# Kortbricka
FLOOR = 3.0          # golvtjocklek: kortets underkant ligger FLOOR över bordet
TRAY_WALL = 2.5
TRAY_DEPTH = 4.0     # hur högt brickans kant greppar kortet (kortet är 7 mm)
MOTOR_PORT = 6       # porten där DC-motorn sitter (vänster kolumn: 1–6)

# Klämventil (kam på motoraxeln trycker en kolv som klämmer slangen mot en brygga)
CAM_R = 6.0          # kamskivans radie
CAM_E = 3.4          # excentricitet: slaglängd = 2*CAM_E
CAM_T = 5.0          # kamskivans tjocklek
SLEEVE_LEN = 12.0    # hur långt hylsan griper över motorhuset
WALL = 2.4

# --------------------------------------------------------------- härledda mått
SHAFT_ABS = FLOOR + SEAT_Z + SHAFT_Z          # axelns höjd över bordet
HOUS_Z0 = FLOOR + SEAT_Z                      # motorhusets underkant över bordet
PLUNGER_H = 8.0
PLUNGER_BOTTOM_OPEN = CAM_R - CAM_E           # kolvens underkant över axeln, öppen ventil
TUBE_FLOOR = PLUNGER_BOTTOM_OPEN + PLUNGER_H  # slangens underkant över axeln (öppen)
SQUEEZE_GAP = 2 * TUBE_WALL * 0.85            # spalt när ventilen är stängd
ANVIL = TUBE_FLOOR + 2 * CAM_E + SQUEEZE_GAP  # bryggans undersida över axeln
TUBE_Z = SHAFT_ABS + TUBE_FLOOR + TUBE_OD / 2  # slangens centrumhöjd över bordet (öppen)
CHAMBER = max(14.0, 1.6 * TUBE_OD)            # kammarens bredd längs axeln (plats för platt slang)
BRIDGE_T = 3.0
HALF_V = HOUS_W / 2 + CLR / 2 + WALL          # halva bredden tvärs axeln

OUT = os.path.dirname(os.path.abspath(__file__))


def box(x0, x1, y0, y1, z0, z1):
    return cq.Workplane("XY").box(x1 - x0, y1 - y0, z1 - z0, centered=False).translate((x0, y0, z0))


# ----------------------------------------------------------------- 01 kortbricka
def tray():
    iw, il = BOARD_W + 0.6, BOARD_L + 0.6
    ow, ol = iw + 2 * TRAY_WALL, il + 2 * TRAY_WALL
    t = box(-ow / 2, ow / 2, -ol / 2, ol / 2, 0, FLOOR + TRAY_DEPTH)
    t = t.cut(box(-iw / 2, iw / 2, -il / 2, il / 2, FLOOR, FLOOR + TRAY_DEPTH + 1))
    # urtag i vänsterkanten där motorhuset sticker ut
    py = BOARD_L / 2 - 10 - (MOTOR_PORT - 1) * PORT_PITCH
    t = t.cut(box(-ow / 2 - 1, -iw / 2 + 0.1, py - 11.5, py + 11.5, FLOOR - 0.01, FLOOR + TRAY_DEPTH + 1))
    # urtag för USB-C (port 8, mittkolumnen vid -y-änden)
    t = t.cut(box(-9, 9, -ol / 2 - 1, -il / 2 + 0.1, FLOOR + 1.0, FLOOR + TRAY_DEPTH + 1))
    # greppurtag på högerkanten för att lyfta ur kortet
    t = t.cut(box(iw / 2 - 0.1, ow / 2 + 1, -10, 10, FLOOR + 1.5, FLOOR + TRAY_DEPTH + 1))
    # lättningshål / skruvhål (M3) i golvet
    t = t.faces("<Z").workplane().rarray(36, 90, 2, 2).hole(3.4)
    t = t.faces("<Z").workplane().rect(40, 60).cutBlind(-1.2)  # spar material, golvet blir 1,8 mm i mitten
    return t


# ------------------------------------------------- 02 ventilhus (klämventil)
# Lokalt koordinatsystem: X utåt längs motoraxeln (0 = motorhusets ändyta),
# Y tvärs axeln (slangen går längs Y), Z = höjd över bordet.
def valve_body():
    zc = SHAFT_ABS
    top = zc + ANVIL + BRIDGE_T
    back0 = 2 + CHAMBER
    # fot
    b = box(-SLEEVE_LEN, back0 + WALL, -20, 20, 0, 3)
    # hylsa över motorhuset
    sleeve_top = HOUS_Z0 - CLR / 2 + HOUS_H + CLR + WALL
    b = b.union(box(-SLEEVE_LEN, 0, -HALF_V, HALF_V, 0, sleeve_top))
    b = b.cut(box(-SLEEVE_LEN - 1, 0.01, -(HOUS_W + CLR) / 2, (HOUS_W + CLR) / 2,
                  HOUS_Z0 - CLR / 2, HOUS_Z0 - CLR / 2 + HOUS_H + CLR))
    # frontplatta med axelhål, bakvägg, golv och brygga
    b = b.union(box(0, 2, -HALF_V, HALF_V, 0, top))
    b = b.union(box(back0, back0 + WALL, -HALF_V, HALF_V, 0, top))
    b = b.union(box(0, back0 + WALL, -HALF_V, HALF_V, 0, 3))
    b = b.union(box(0, back0 + WALL, -HALF_V, HALF_V, zc + ANVIL, top))
    # sidoväggar (utanför kamens svep) och styrlister för kolven
    guide_top = zc + TUBE_FLOOR - 0.2
    b = b.union(box(2, back0, CAM_R + CAM_E + 0.4, HALF_V, 0, guide_top))
    b = b.union(box(2, back0, -HALF_V, -(CAM_R + CAM_E + 0.4), 0, guide_top))
    rib_z0 = zc + 0.2 + ((CAM_R + CAM_E) ** 2 - 5.2 ** 2) ** 0.5
    b = b.union(box(2, back0, 5.2, CAM_R + CAM_E + 0.5, rib_z0, guide_top))
    b = b.union(box(2, back0, -(CAM_R + CAM_E + 0.5), -5.2, rib_z0, guide_top))
    # öppning i golvet under kammaren: kammen sätts in underifrån, vatten rinner ut
    b = b.cut(box(2.5, back0 - 0.5, -(CAM_R + CAM_E + 0.3), CAM_R + CAM_E + 0.3, -1, 4))
    # axelhål genom frontplattan
    hole = cq.Workplane("YZ").center(0, zc).circle(3.6).extrude(4).translate((-1, 0, 0))
    b = b.cut(hole)
    # buntbandsspår i hylsan + skruvhål i foten
    b = b.cut(box(-SLEEVE_LEN + 3, -SLEEVE_LEN + 7, -HALF_V - 1, HALF_V + 1, sleeve_top - 1.2, sleeve_top + 1))
    for y in (-16, 16):
        b = b.cut(cq.Workplane("XY").center(-SLEEVE_LEN + 6, y).circle(1.7).extrude(5))
    return b


# ----------------------------------------------------------------- 03 kam
def cam():
    c = cq.Workplane("XY").center(CAM_E, 0).circle(CAM_R).extrude(CAM_T)
    hub = cq.Workplane("XY").circle(3.2).extrude(CAM_T + 1.5)  # nav mot frontplattan
    c = c.union(hub)
    d = SHAFT_D + 0.15
    hole = cq.Workplane("XY").circle(d / 2).extrude(CAM_T + 3)
    if SHAFT_FLAT < SHAFT_D:
        hole = hole.cut(box(-d, d, d / 2 - (SHAFT_D - SHAFT_FLAT) - 0.0, d, -1, CAM_T + 4))
    c = c.cut(hole.translate((0, 0, -0.5)))
    # markering vid högsta punkten (= stängd ventil)
    c = c.cut(box(CAM_E + CAM_R - 1.2, CAM_E + CAM_R + 1, -0.5, 0.5, CAM_T - 0.6, CAM_T + 1))
    return c


# ----------------------------------------------------------------- 04 kolv
def plunger():
    lx = CHAMBER - 0.5
    p = box(0, lx, -4.8, 4.8, 0, PLUNGER_H)
    p = p.edges("|X and >Z").fillet(1.5)
    return p


# ----------------------------------------------------------------- 05 slanghållare
def tube_support(height=None):
    h = TUBE_Z if height is None else height
    r = TUBE_OD / 2 + 0.3
    s = box(-15, 15, -12, 12, 0, 3)
    s = s.union(box(-8, 8, -5, 5, 0, h + r + 2))
    s = s.cut(cq.Workplane("XZ").center(0, h).circle(r).extrude(6, both=True))
    s = s.cut(box(-r * 0.8, r * 0.8, -6, 6, h, h + r + 3))  # öppen uppåt: snäpp i slangen
    s = s.cut(box(-9, 9, -2, 2, h - r - 5, h - r - 2))      # buntbandsspår
    for x in (-11, 11):
        s = s.cut(cq.Workplane("XY").center(x, 0).circle(1.7).extrude(4))
    return s


# ----------------------------------------------------------------- 06 läckkoppling
# Rak slangkoppling (hullingar för TUBE_ID) med en sidoport för en M3-skruv.
# Skruva in = tätt. Skruva ut ett varv = vattnet sprutar längs gängan: en äkta läcka.
def leak_coupler():
    body_h, barb_h = 14.0, 15.0
    c = cq.Workplane("XY").rect(14, 14).extrude(body_h).translate((0, 0, barb_h))
    def barbs(z0, up):
        w = cq.Workplane("XY")
        out = None
        for i in range(3):
            seg = (cq.Workplane("XY").circle(TUBE_ID / 2 + 0.6).workplane(offset=4.5)
                   .circle(TUBE_ID / 2 - 0.3).loft())
            if not up:
                seg = seg.mirror("XY")
            off = z0 + (i * 4.5 if up else -i * 4.5)
            seg = seg.translate((0, 0, off))
            out = seg if out is None else out.union(seg)
        return out
    c = c.union(barbs(barb_h + body_h, True)).union(barbs(barb_h, False))
    c = c.union(cq.Workplane("XY").circle(TUBE_ID / 2 - 0.3).extrude(barb_h + body_h + 13.5)
                .translate((0, 0, 1.5)))
    total = barb_h + body_h + 13.5 + 1.5
    c = c.translate((0, 0, -1.5 + 1.5))
    c = c.cut(cq.Workplane("XY").circle(1.9).extrude(total + 10).translate((0, 0, -5)))  # genomgående lopp
    boss = cq.Workplane("YZ").center(0, barb_h + body_h / 2).circle(5).extrude(7).translate((7, 0, 0))
    c = c.union(boss)
    c = c.cut(cq.Workplane("YZ").center(0, barb_h + body_h / 2).circle(1.25).extrude(20).translate((0, 0, 0)))
    return c


# ----------------------------------------------------------------- 07 droppskål
def drip_tray():
    t = box(-45, 45, -30, 30, 0, 16)
    t = t.cut(box(-43, 43, -28, 28, 2, 17))
    t = t.edges("|Z").fillet(3)
    return t


PARTS = {
    "01_kortbricka": tray,
    "02_ventilhus": valve_body,
    "03_kam": cam,
    "04_kolv": plunger,
    "05_slanghallare": tube_support,
    "06_lackkoppling": leak_coupler,
    "07_droppskal": drip_tray,
}


def assembly():
    """Hela riggen på plats, med kortet och modulerna som enkla block (skrivs inte ut)."""
    a = cq.Assembly(name="lackvakt_demorigg")
    col = lambda r, g, b: cq.Color(r, g, b, 1)
    a.add(tray(), name="01_kortbricka", color=col(0.85, 0.85, 0.85))
    # kortet och modulerna (referens)
    a.add(box(-BOARD_W / 2, BOARD_W / 2, -BOARD_L / 2, BOARD_L / 2, FLOOR, FLOOR + BOARD_T),
          name="REF_atech_kort", color=col(0.93, 0.93, 0.9))
    py = BOARD_L / 2 - 10 - (MOTOR_PORT - 1) * PORT_PITCH
    edge = -BOARD_W / 2
    a.add(box(edge - HOUS_OVERHANG, edge + 0.75, py - HOUS_W / 2, py + HOUS_W / 2, HOUS_Z0, HOUS_Z0 + HOUS_H),
          name="REF_dc_motor", color=col(0.15, 0.15, 0.17))
    a.add(cq.Workplane("YZ").center(py, SHAFT_ABS).circle(SHAFT_D / 2).extrude(SHAFT_LEN)
          .translate((edge - HOUS_OVERHANG - SHAFT_LEN, 0, 0)), name="REF_axel", color=col(0.8, 0.8, 0.8))
    # ventilen: lokalt X pekar utåt längs axeln = globalt -X
    face = edge - HOUS_OVERHANG
    loc = cq.Location(cq.Vector(face, py, 0), cq.Vector(0, 0, 1), 180)
    a.add(valve_body(), name="02_ventilhus", loc=loc, color=col(0.2, 0.55, 0.9))
    a.add(cam().rotate((0, 0, 0), (0, 1, 0), 90).rotate((0, 0, 0), (1, 0, 0), 90),
          name="03_kam", loc=cq.Location(cq.Vector(face - 2.8 - CAM_T, py, SHAFT_ABS)), color=col(0.95, 0.45, 0.1))
    a.add(plunger(), name="04_kolv",
          loc=cq.Location(cq.Vector(face - 2.2, py, SHAFT_ABS + PLUNGER_BOTTOM_OPEN), cq.Vector(0, 0, 1), 180),
          color=col(0.95, 0.75, 0.1))
    # slangen längs Y, vänster om kortet
    tx = face - (2 + CHAMBER / 2)
    a.add(cq.Workplane("XZ").center(tx, TUBE_Z).circle(TUBE_OD / 2).circle(TUBE_ID / 2).extrude(-230)
          .translate((0, -110, 0)), name="REF_silikonslang", color=col(0.7, 0.85, 1.0))
    for i, y in enumerate((-95, 95)):
        a.add(tube_support(), name=f"05_slanghallare_{i + 1}",
              loc=cq.Location(cq.Vector(tx, y, 0), cq.Vector(0, 0, 1), 90), color=col(0.6, 0.6, 0.65))
    leak_y = 15.0  # mellan AHT20 (port 3) och mikrofonen (port 1–2), se README
    a.add(leak_coupler(), name="06_lackkoppling",
          loc=cq.Location(cq.Vector(tx, leak_y + 21.5, TUBE_Z), cq.Vector(1, 0, 0), 90), color=col(0.9, 0.2, 0.2))
    a.add(drip_tray(), name="07_droppskal", loc=cq.Location(cq.Vector(tx, leak_y, 0)), color=col(0.3, 0.7, 0.9))
    return a


if __name__ == "__main__":
    os.makedirs(os.path.join(OUT, "step"), exist_ok=True)
    os.makedirs(os.path.join(OUT, "stl"), exist_ok=True)
    for name, fn in PARTS.items():
        part = fn()
        cq.exporters.export(part, os.path.join(OUT, "step", f"{name}.step"))
        cq.exporters.export(part, os.path.join(OUT, "stl", f"{name}.stl"), tolerance=0.05, angularTolerance=0.1)
        bb = part.val().BoundingBox()
        print(f"{name:20s} {bb.xlen:6.1f} x {bb.ylen:6.1f} x {bb.zlen:6.1f} mm  volym {part.val().Volume() / 1000:6.1f} cm3")
    asm = assembly()
    asm.save(os.path.join(OUT, "step", "00_hela_riggen.step"))
    cq.exporters.export(asm.toCompound(), os.path.join(OUT, "stl", "00_hela_riggen_REFERENS.stl"), tolerance=0.1)
    print(f"\nAxelhöjd {SHAFT_ABS:.2f} mm, slangens centrum {TUBE_Z:.2f} mm över bordet, "
          f"slaglängd {2 * CAM_E:.1f} mm, spalt stängd {SQUEEZE_GAP:.2f} mm")
