"""Luxury sport jetboat, Blender 4.5 -> glTF.

Axes: +X = bow, +Y = port, +Z = up, waterline z=0, length ~6.1 m.
Run: blender -b -P build_boat.py
"""
import bpy, bmesh, math, os, random
from mathutils import Vector, Euler

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "app", "assets")
os.makedirs(OUT, exist_ok=True)
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb(hexstr):
    h = hexstr.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)


def make_mat(name, hexcol, rough=0.5, metal=0.0, alpha=1.0, emission=0.0,
             coat=0.0, coat_rough=0.1, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    c = srgb(hexcol)
    b.inputs["Base Color"].default_value = (*c, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    if "Sheen Weight" in b.inputs:
        b.inputs["Sheen Weight"].default_value = sheen
        b.inputs["Sheen Tint"].default_value = (*srgb("#fff3dd"), 1.0)
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
        m.show_transparent_back = False
    if emission > 0:
        b.inputs["Emission Color"].default_value = (*c, 1.0)
        b.inputs["Emission Strength"].default_value = emission
    return m


def mesh_obj(name, verts, faces, mat, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate(); me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    return ob


def cube(name, size, loc, mat, rot=(0, 0, 0), bevel=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        b = ob.modifiers.new("bev", "BEVEL")
        b.width = bevel
        b.segments = 2
    ob.data.materials.append(mat)
    return ob


def cyl(name, r, depth, loc, mat, rot=(0, 0, 0), verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def sph(name, r, loc, mat, scale=(1, 1, 1), subdiv=2, smooth=True):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=r, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = smooth
    return ob


def tube(name, p1, p2, r, mat, verts=10):
    a, b = Vector(p1), Vector(p2)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(a + b) / 2)
    ob = bpy.context.object
    ob.name = name
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


# ---------------------------------------------------------------- palette
ORANGE = make_mat("GelcoatOrange", "#d9561f", 0.3, coat=0.6, coat_rough=0.1)
ORANGE_D = make_mat("GelcoatOrangeDeep", "#b23f12", 0.3, coat=0.7, coat_rough=0.1)
CREAM = make_mat("LeatherCream", "#efe2c9", 0.6, sheen=0.35)
CREAM_D = make_mat("LeatherCreamShade", "#d9c8a9", 0.64, sheen=0.3)
NAVY = make_mat("Navy", "#16365f", 0.44)
NAVY_D = make_mat("NavyDeep", "#0e2440", 0.5)
WHITE = make_mat("GlossWhite", "#f6f1e6", 0.28, coat=0.8, coat_rough=0.08)
TEAK = [make_mat(f"Teak{i}", c, 0.52) for i, c in enumerate(["#a9713f", "#b87c46", "#c2874e", "#9c6739"])]
CAULK = make_mat("TeakCaulk", "#2b2622", 0.72)
CHROME = make_mat("Chrome", "#dfe4e8", 0.1, metal=1.0)
CHROME_D = make_mat("ChromeDark", "#8f969c", 0.18, metal=1.0)
CARBON = make_mat("Carbon", "#15181d", 0.32, metal=0.55)
RUBBER = make_mat("Rubber", "#1a1c1e", 0.78)
GLASS = make_mat("GlassTint", "#7fb4c6", 0.06, alpha=0.26)
SCREEN = make_mat("ScreenCyan", "#58d8ff", 0.2, emission=4.0)
SCREEN_W = make_mat("ScreenWarm", "#ffe0a0", 0.2, emission=2.2)
NAV_RED = make_mat("NavRed", "#ff2a1a", 0.3, emission=8.0)
NAV_GREEN = make_mat("NavGreen", "#25ff86", 0.3, emission=8.0)
NAV_WHITE = make_mat("NavWhite", "#fff4dc", 0.3, emission=7.0)
LED = make_mat("LedWarm", "#ffd9a0", 0.4, emission=3.5)
LED_BLUE = make_mat("LedBlue", "#6fe6ff", 0.3, emission=4.0)
VEST = make_mat("VestYellow", "#edb760", 0.6, sheen=0.2)
WET = make_mat("WetsuitNavy", "#1a2b45", 0.64)
SKIN = make_mat("CrewSkin", "#c98a63", 0.62)
SKIN_D = make_mat("CrewSkinShade", "#b2754f", 0.64)
HAIR_B = make_mat("HairBrown", "#35231a", 0.72)
HAIR_L = make_mat("HairBlonde", "#d9ad63", 0.66)
SUN = make_mat("Sunglasses", "#101317", 0.16, metal=0.7)

# ---------------------------------------------------------------- hull loft
# x, deck half-beam, chine half-beam, deck z, chine z, keel z
SECTIONS = [
    (3.05, 0.05, 0.02, 0.80, 0.58, 0.40),
    (2.85, 0.30, 0.20, 0.82, 0.55, 0.30),
    (2.50, 0.62, 0.45, 0.84, 0.50, 0.18),
    (2.00, 0.88, 0.68, 0.84, 0.44, 0.05),
    (1.35, 1.05, 0.84, 0.83, 0.36, -0.08),
    (0.55, 1.14, 0.93, 0.82, 0.30, -0.20),
    (-0.35, 1.16, 0.95, 0.81, 0.28, -0.26),
    (-1.25, 1.14, 0.93, 0.80, 0.28, -0.25),
    (-2.05, 1.08, 0.88, 0.79, 0.30, -0.20),
    (-2.70, 1.00, 0.80, 0.78, 0.34, -0.12),
]

verts, faces, ring = [], [], []
for (x, wd, wc, zd, zc, zk) in SECTIONS:
    ring.append(len(verts))
    verts += [(x, wd, zd), (x, wc, zc), (x, 0.0, zk), (x, -wc, zc), (x, -wd, zd)]
for s in range(len(SECTIONS) - 1):
    a, b = ring[s], ring[s + 1]
    faces += [
        (a + 0, a + 1, b + 1, b + 0),
        (a + 1, a + 2, b + 2, b + 1),
        (a + 2, a + 3, b + 3, b + 2),
        (a + 3, a + 4, b + 4, b + 3),
        (a + 0, b + 0, b + 4, a + 4),
    ]
a = ring[-1]
faces.append((a + 0, a + 1, a + 2, a + 3, a + 4))
a = ring[0]
faces.append((a + 4, a + 3, a + 2, a + 1, a + 0))
hull = mesh_obj("Boat_Hull", verts, faces, ORANGE, smooth=True)

# longitudinal spray rails / stepped chine
for side in (1, -1):
    for i in range(4):
        x0 = 2.2 - i * 1.05
        cube(f"Boat_Strake{i}_{side}", (0.90, 0.06, 0.06),
             (x0, side * (0.90 + i * 0.015), 0.13 - i * 0.02), ORANGE_D,
             rot=(0, math.radians(-3), 0), bevel=0.015)

# ---------------------------------------------------------------- stripes + rails
def strip(name, mat, off_out, z_off, inset, width, z_top):
    vs, fs = [], []
    for (x, wd, wc, zd, zc, zk) in SECTIONS:
        vs += [(x, wd + off_out, zd + z_off), (x, max(0.02, wd - inset), zd + z_top)]
    for s in range(len(SECTIONS) - 1):
        a, b = s * 2, (s + 1) * 2
        fs.append((a, a + 1, b + 1, b))
    ob = mesh_obj(name + "_P", vs, fs, mat)
    ob2 = ob.copy(); ob2.data = ob.data.copy(); ob2.name = name + "_S"
    bpy.context.collection.objects.link(ob2)
    ob2.scale = (1, -1, 1)
    bpy.context.view_layer.objects.active = ob2
    ob2.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob2.select_set(False)


strip("Boat_SheerWhite", WHITE, 0.012, 0.015, 0.11, 0.02, 0.045)
strip("Boat_RubRailChrome", CHROME, 0.045, -0.045, 0.02, 0.05, -0.005)
strip("Boat_BootNavy", NAVY, 0.02, -0.30, 0.02, 0.16, -0.16)

# chrome bow rails
for side in (1, -1):
    pts = [(2.72, side * 0.42, 0.95), (2.25, side * 0.78, 0.99), (1.55, side * 1.0, 1.0), (0.95, side * 1.08, 0.99)]
    for i in range(len(pts) - 1):
        tube(f"BowRail_{side}_{i}", pts[i], pts[i + 1], 0.022, CHROME)
    for i, p in enumerate(pts):
        tube(f"BowRailPost_{side}_{i}", (p[0], p[1], 0.82), p, 0.016, CHROME_D)

# side grab rails along the cockpit
for side in (1, -1):
    tube(f"GrabRail_{side}", (0.9, side * 1.06, 0.98), (-1.5, side * 1.06, 0.97), 0.024, CHROME)
    for x in (0.85, -0.3, -1.45):
        tube(f"GrabPost_{side}_{x}", (x, side * 1.06, 0.80), (x, side * 1.06, 0.98), 0.014, CHROME_D)

# cleats
for side in (1, -1):
    for x in (1.9, 0.1, -1.9):
        tube(f"Cleat_{side}_{x}", (x - 0.13, side * 1.02, 0.84), (x + 0.13, side * 1.02, 0.84), 0.025, CHROME)
        tube(f"CleatStem_{side}_{x}", (x, side * 1.02, 0.78), (x, side * 1.02, 0.84), 0.022, CHROME)

# ---------------------------------------------------------------- teak decks
def teak_field(name, x0, x1, y0, y1, z, plank=0.105, thick=0.022, along_x=True):
    idx = 0
    if along_x:
        y = y0
        while y < y1 - 0.01:
            y2 = min(y1, y + plank - 0.012)
            cube(f"{name}_P{idx}", (x1 - x0, y2 - y, thick), ((x0 + x1) / 2, (y + y2) / 2, z),
                 TEAK[idx % len(TEAK)], bevel=0.002)
            y = y2 + 0.012
            idx += 1
    else:
        x = x0
        while x < x1 - 0.01:
            x2 = min(x1, x + plank - 0.012)
            cube(f"{name}_P{idx}", (x2 - x, y1 - y0, thick), ((x + x2) / 2, (y0 + y1) / 2, z),
                 TEAK[idx % len(TEAK)], bevel=0.002)
            x = x2 + 0.012
            idx += 1
    return idx


teak_field("CockpitTeak", -1.95, 0.95, -0.80, 0.80, 0.825)
teak_field("SunpadTeak", -2.62, -1.95, -0.94, 0.94, 0.825)
teak_field("SwimTeak", -3.45, -2.72, -0.98, 0.98, 0.34, plank=0.115, thick=0.03)

# cockpit rim in cream vinyl
for nm, size, loc in [
    ("Rim_F", (2.95, 0.08, 0.16), (-0.5, 0.82, 0.87)),
    ("Rim_B", (2.95, 0.08, 0.16), (-0.5, -0.82, 0.87)),
    ("Rim_L", (0.08, 1.7, 0.16), (-1.97, 0, 0.87)),
    ("Rim_R", (0.08, 1.7, 0.16), (0.97, 0, 0.87)),
]:
    cube(nm, size, loc, CREAM, bevel=0.03)

# ---------------------------------------------------------------- console + helm
cube("Helm_Console", (0.62, 0.84, 0.38), (0.38, 0, 0.97), CARBON, bevel=0.04)
cube("Helm_Top", (0.68, 0.9, 0.06), (0.38, 0, 1.15), CREAM, bevel=0.03)
cube("Helm_ChromeTrim", (0.70, 0.92, 0.025), (0.38, 0, 1.185), CHROME, bevel=0.01)
for i, y in enumerate((0.22, -0.22)):
    cube(f"Helm_ScreenFrame{i}", (0.04, 0.34, 0.24), (0.70, y, 1.27), CHROME_D,
         rot=(0, math.radians(-22), 0), bevel=0.012)
    cube(f"Helm_Screen{i}", (0.012, 0.30, 0.20), (0.725, y, 1.27), SCREEN if i == 0 else SCREEN_W,
         rot=(0, math.radians(-22), 0), bevel=0.004)
for i, y in enumerate((0.40, -0.40)):
    cyl(f"Helm_GaugeRing{i}", 0.075, 0.02, (0.62, y, 1.16), CHROME, rot=(0, math.radians(90), 0), verts=16)
    cyl(f"Helm_GaugeFace{i}", 0.06, 0.012, (0.635, y, 1.16), NAVY_D, rot=(0, math.radians(90), 0), verts=16)
bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.024,
                                 location=(0.08, 0.28, 1.18), rotation=(0, math.radians(96), 0),
                                 major_segments=20, minor_segments=8)
wheel = bpy.context.object
wheel.name = "Helm_Wheel"
wheel.data.materials.append(CHROME)
cyl("Helm_WheelHub", 0.055, 0.09, (0.08, 0.28, 1.18), CHROME_D, rot=(0, math.radians(96), 0))
for ang in (0, 120, 240):
    a = math.radians(ang)
    tube(f"Helm_Spoke{ang}", (0.08, 0.28, 1.18),
         (0.08, 0.28 + 0.17 * math.cos(a), 1.18 + 0.17 * math.sin(a)), 0.012, CHROME_D)
cube("Helm_ThrottleBase", (0.18, 0.12, 0.04), (0.42, 0.62, 1.17), CHROME_D, bevel=0.01)
tube("Helm_Throttle", (0.42, 0.62, 1.18), (0.30, 0.62, 1.32), 0.018, CHROME)
sph("Helm_ThrottleKnob", 0.035, (0.30, 0.62, 1.33), NAVY_D, subdiv=1)
cyl("Helm_Compass", 0.06, 0.03, (0.18, 0, 1.20), CHROME, verts=16)
for i, (x, y) in enumerate([(0.55, 0.86), (0.55, -0.86), (-1.35, 0.86), (-1.35, -0.86)]):
    cyl(f"CupHolder{i}", 0.05, 0.02, (x, y, 0.85), CHROME, verts=14)
    cyl(f"CupHole{i}", 0.035, 0.008, (x, y, 0.862), NAVY_D, verts=14)

# windscreen: three tinted panels + chrome frame
def panel(name, pts, mat):
    fs = [(0, 1, 2, 3)] if len(pts) == 4 else [(0, 1, 2)]
    return mesh_obj(name, pts, fs, mat)


for i, (y0, y1) in enumerate([(-0.72, -0.24), (-0.24, 0.24), (0.24, 0.72)]):
    panel(f"Screen_P{i}", [(0.92, y0, 1.22), (0.92, y1, 1.22), (0.74, y1, 1.46), (0.74, y0, 1.46)], GLASS)
    tube(f"ScreenFrameTop{i}", (0.74, y0, 1.46), (0.74, y1, 1.46), 0.02, CHROME)
    tube(f"ScreenFrameBot{i}", (0.92, y0, 1.22), (0.92, y1, 1.22), 0.018, CHROME)
for y in (-0.72, -0.24, 0.24, 0.72):
    tube(f"ScreenFramePost{y}", (0.92, y, 1.22), (0.74, y, 1.46), 0.018, CHROME)

# ---------------------------------------------------------------- seats
def seat(name, x, y, width=0.52, leather=CREAM, piping=NAVY, back_h=0.56):
    cube(f"{name}_Base", (0.56, width, 0.14), (x, y, 0.86), NAVY_D, bevel=0.03)
    cube(f"{name}_Cushion", (0.60, width, 0.16), (x, y, 0.96), leather, bevel=0.06)
    cube(f"{name}_Back", (0.16, width, back_h), (x - 0.30, y, 1.19), leather,
         rot=(0, math.radians(-10), 0), bevel=0.06)
    tube(f"{name}_PipeCushF", (x + 0.28, y - width / 2 + 0.03, 1.04), (x + 0.28, y + width / 2 - 0.03, 1.04), 0.012, piping)
    tube(f"{name}_PipeBack", (x - 0.24, y - width / 2 + 0.03, 1.45), (x - 0.24, y + width / 2 - 0.03, 1.45), 0.012, piping)
    for k in range(4):
        yy = y - width / 2 + 0.09 + k * (width - 0.18) / 3
        tube(f"{name}_Stitch{k}", (x - 0.225, yy, 1.23), (x - 0.225, yy, 1.39), 0.004, CREAM_D)
    tube(f"{name}_Pedestal", (x, y, 0.80), (x, y, 0.86), 0.05, CHROME_D)


seat("Seat_Driver", -0.55, 0.31)
seat("Seat_Passenger", -0.55, -0.31)

cube("Sunpad_Base", (1.15, 1.55, 0.14), (-2.25, 0, 0.84), CREAM_D, bevel=0.05)
for i, y in enumerate((-0.55, 0.0, 0.55)):
    cube(f"Sunpad_Cushion{i}", (1.10, 0.50, 0.13), (-2.25, y, 0.96), CREAM, bevel=0.06)
    tube(f"Sunpad_Pipe{i}", (-2.80, y - 0.25, 1.03), (-1.70, y - 0.25, 1.03), 0.012, NAVY)
    tube(f"Sunpad_Stitch{i}", (-2.78, y, 1.035), (-1.72, y, 1.035), 0.004, CREAM_D)
for i, y in enumerate((-0.42, 0.42)):
    cube(f"BowPad{i}", (1.05, 0.78, 0.13), (1.62, y, 0.88), CREAM, bevel=0.06)
    tube(f"BowPadPipe{i}", (1.10, y - 0.37, 0.95), (2.14, y - 0.37, 0.95), 0.012, NAVY)
    tube(f"BowPadStitch{i}", (1.12, y, 0.947), (2.12, y, 0.947), 0.004, CREAM_D)

# ---------------------------------------------------------------- sport arch + speakers
ARCH = [(-1.55, 1.02, 0.80), (-1.62, 1.04, 1.45), (-1.58, 1.00, 2.05), (-1.50, 0.95, 2.25)]
for side in (1, -1):
    for i in range(len(ARCH) - 1):
        p0 = (ARCH[i][0], side * ARCH[i][1], ARCH[i][2])
        p1 = (ARCH[i + 1][0], side * ARCH[i + 1][1], ARCH[i + 1][2])
        tube(f"Arch_{side}_{i}", p0, p1, 0.045, CHROME)
    cyl(f"ArchSpeaker_{side}", 0.13, 0.10, (-1.42, side * 0.86, 1.92), CARBON,
        rot=(0, math.radians(90), 0), verts=16)
    cyl(f"ArchSpeakerRing_{side}", 0.135, 0.015, (-1.36, side * 0.86, 1.92), CHROME,
        rot=(0, math.radians(90), 0), verts=16)
tube("Arch_Top", (-1.50, 0.95, 2.25), (-1.50, -0.95, 2.25), 0.045, CHROME)
tube("Arch_TowEye", (-1.55, 0, 2.25), (-1.55, 0, 2.40), 0.03, CHROME_D)
sph("Arch_NavLight", 0.045, (-1.48, 0, 2.27), NAV_WHITE, subdiv=1)

for side in (1, -1):
    cube(f"LedStrip_{side}", (2.6, 0.02, 0.025), (-0.55, side * 0.80, 0.795), LED, bevel=0.004)

# ---------------------------------------------------------------- stern hardware
cyl("Jet_Nozzle", 0.18, 0.30, (-2.78, 0, 0.34), CHROME_D, rot=(0, math.radians(90), 0), verts=18)
bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.03, location=(-2.93, 0, 0.34),
                                 rotation=(0, math.radians(90), 0), major_segments=18, minor_segments=8)
ring = bpy.context.object
ring.name = "Jet_Ring"
ring.data.materials.append(ORANGE_D)
cube("Jet_Deflector", (0.18, 0.34, 0.05), (-2.90, 0, 0.22), CHROME_D, rot=(0, math.radians(18), 0), bevel=0.01)
cyl("Stern_Led", 0.035, 0.02, (-2.80, 0, 0.12), LED_BLUE, rot=(0, math.radians(90), 0), verts=12)

tube("Ladder_RailA", (-3.10, 0.72, 0.42), (-3.42, 0.72, -0.35), 0.022, CHROME)
tube("Ladder_RailB", (-3.10, 0.46, 0.42), (-3.42, 0.46, -0.35), 0.022, CHROME)
for i in range(3):
    tube(f"Ladder_Step{i}", (-3.16 - i * 0.08, 0.46, 0.22 - i * 0.20),
         (-3.16 - i * 0.08, 0.72, 0.22 - i * 0.20), 0.016, CHROME_D)

sph("Nav_Red", 0.045, (2.55, 0.60, 0.78), NAV_RED, subdiv=1)
sph("Nav_Green", 0.045, (2.55, -0.60, 0.78), NAV_GREEN, subdiv=1)
tube("Bow_Roller", (2.88, 0, 0.78), (3.12, 0, 0.74), 0.035, CHROME_D)

# ---------------------------------------------------------------- crew
def rider(tag, y, hair_mat, skin_mat=SKIN):
    x = -0.52
    cube(f"Rider_{tag}_Shorts", (0.34, 0.40, 0.26), (x + 0.04, y, 0.93), WET, rot=(0, math.radians(-6), 0), bevel=0.05)
    cube(f"Rider_{tag}_Torso", (0.32, 0.38, 0.44), (x + 0.02, y, 1.15), WET, rot=(0, math.radians(-8), 0), bevel=0.07)
    cube(f"Rider_{tag}_Vest", (0.36, 0.42, 0.32), (x + 0.03, y, 1.20), VEST, rot=(0, math.radians(-8), 0), bevel=0.05)
    cube(f"Rider_{tag}_VestStrapH", (0.37, 0.06, 0.33), (x + 0.03, y, 1.20), NAVY_D, rot=(0, math.radians(-8), 0), bevel=0.006)
    cyl(f"Rider_{tag}_Neck", 0.055, 0.09, (x + 0.06, y, 1.38), skin_mat, verts=10)
    sph(f"Rider_{tag}_Head", 0.115, (x + 0.075, y, 1.48), skin_mat, scale=(0.95, 0.88, 1.03))
    sph(f"Rider_{tag}_Hair", 0.12, (x + 0.02, y, 1.525), hair_mat, scale=(1.0, 0.98, 0.66), subdiv=2)
    cube(f"Rider_{tag}_Shades", (0.02, 0.15, 0.045), (x + 0.185, y, 1.50), SUN, bevel=0.006)
    tube(f"Rider_{tag}_ThighL", (x + 0.02, y + 0.13, 0.98), (x + 0.36, y + 0.15, 0.92), 0.085, WET)
    tube(f"Rider_{tag}_ThighR", (x + 0.02, y - 0.13, 0.98), (x + 0.36, y - 0.15, 0.92), 0.085, WET)
    tube(f"Rider_{tag}_ShinL", (x + 0.36, y + 0.15, 0.92), (x + 0.48, y + 0.16, 0.74), 0.06, WET)
    tube(f"Rider_{tag}_ShinR", (x + 0.36, y - 0.15, 0.92), (x + 0.48, y - 0.16, 0.74), 0.06, WET)


rider("Driver", 0.31, HAIR_B)
rider("Passenger", -0.31, HAIR_L)

for side, sy in (("P", 0.20), ("S", -0.20)):
    tube(f"Rider_Driver_Upper{side}", (-0.42, 0.31 + sy * 0.8, 1.31), (-0.14, 0.30 + sy * 0.7, 1.12), 0.062, WET)
    tube(f"Rider_Driver_Fore{side}", (-0.14, 0.30 + sy * 0.7, 1.12), (0.02, 0.28 + sy * 0.55, 1.18), 0.05, SKIN)
    tube(f"Rider_Pass_Upper{side}", (-0.42, -0.31 + sy * 0.8, 1.31), (-0.20, -0.31 + sy * 0.7, 1.10), 0.062, WET)
    tube(f"Rider_Pass_Fore{side}", (-0.20, -0.31 + sy * 0.7, 1.10), (0.06, -0.34, 1.02), 0.05, SKIN)
cyl("Rider_Driver_Watch", 0.045, 0.03, (-0.03, 0.41, 1.17), CHROME_D, rot=(0, math.radians(90), 0), verts=10)

# ---------------------------------------------------------------- export
for ob in bpy.context.scene.objects:
    if ob.type == 'MESH' and max(ob.dimensions) > 2.2:
        print("BIG", ob.name, tuple(round(v, 2) for v in ob.dimensions),
              [m.name for m in ob.data.materials])
for ob in bpy.context.scene.objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = hull
glb = os.path.join(OUT, "boat.glb")
bpy.ops.export_scene.gltf(
    filepath=glb, export_format="GLB", use_selection=True, export_apply=True,
    export_yup=True, export_cameras=False, export_lights=False,
)
print("WROTE", glb, os.path.getsize(glb), "bytes", "objects", len(bpy.context.scene.objects))

# ---------------------------------------------------------------- previews
def setup_render():
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene = bpy.context.scene
    scene.camera = cam
    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 4.2
    sun_data.angle = math.radians(6)
    sun = bpy.data.objects.new("sun", sun_data)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = Euler((math.radians(52), 0, math.radians(-35)))
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.55, 0.82, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 660
    scene.eevee.use_raytracing = True
    return cam


cam = setup_render()
shots = [
    ((-8.4, 6.4, 3.5), Euler((math.radians(74), 0, math.radians(-127))), 60, "preview_boat.png"),
    ((8.2, 6.0, 3.1), Euler((math.radians(74), 0, math.radians(52))), 62, "preview_boat_front.png"),
]
for loc, rot, lens, name in shots:
    cam.location = loc
    target = Vector((0.0, 0.0, 0.9))
    cam.rotation_euler = (target - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    bpy.context.scene.render.filepath = os.path.join(os.path.dirname(os.path.abspath(__file__)), name)
    bpy.ops.render.render(write_still=True)
    print("RENDER", bpy.context.scene.render.filepath)
